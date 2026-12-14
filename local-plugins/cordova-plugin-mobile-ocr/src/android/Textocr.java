package com.neutrinos.ocrplugin;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;

import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.io.InputStream;

public class Textocr extends CordovaPlugin {
    // bigger photos are decoded at a lower resolution, so that they fit in memory
    private static final int MAX_SIDE = 6000;
    // a line this short may be a small plate the recognizer misread, ex: "AS14MP" read as "ASGMP"
    private static final int MIN_LINE_CHARS = 4;
    private static final int MAX_LINE_CHARS = 10;
    // its text is read again enlarged to this height, the recognizer's best size for it
    private static final int TARGET_TEXT_HEIGHT = 64;
    private static final int MAX_REREADS = 8;

    private TextRecognizer recognizer;

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext) {
        if (!action.equals("recText")) {
            return false;
        }
        cordova.getThreadPool().execute(() -> {
            Bitmap photo = null;
            try {
                photo = decodeUpright(Uri.parse(args.getString(0)));
                Text text = recognize(photo);

                JSONArray texts = new JSONArray();
                for (Text.TextBlock block : text.getTextBlocks()) {
                    for (Text.Line line : block.getLines()) {
                        texts.put(toJSON(line.getText(), line.getBoundingBox()));
                    }
                }
                for (Text.TextBlock block : text.getTextBlocks()) {
                    texts.put(toJSON(block.getText(), block.getBoundingBox()));
                }
                rereadSmallLines(photo, text, texts);

                JSONObject result = new JSONObject();
                result.put("width", photo.getWidth());
                result.put("height", photo.getHeight());
                result.put("texts", texts);
                callbackContext.success(result);
            } catch (Exception | OutOfMemoryError e) {
                callbackContext.error(String.valueOf(e.getMessage()));
            } finally {
                if (photo != null) {
                    photo.recycle();
                }
            }
        });
        return true;
    }

    // small text is often misread, ex: "14" as "G", and read right once enlarged: the lines read again
    // are added after the others, with their boxes on the photo
    private void rereadSmallLines(Bitmap photo, Text text, JSONArray texts) throws Exception {
        int rereads = 0;
        for (Text.TextBlock block : text.getTextBlocks()) {
            for (Text.Line line : block.getLines()) {
                Rect box = line.getBoundingBox();
                int chars = line.getText().replaceAll("[^A-Za-z0-9]", "").length();
                if (box == null || chars < MIN_LINE_CHARS || chars > MAX_LINE_CHARS ||
                        box.height() >= TARGET_TEXT_HEIGHT || rereads >= MAX_REREADS) {
                    continue;
                }
                rereads++;

                // with a margin, the recognizer needs some space around the text
                int margin = box.height();
                Rect crop = new Rect(box.left - 2 * margin, box.top - margin, box.right + 2 * margin, box.bottom + margin);
                if (!crop.intersect(0, 0, photo.getWidth(), photo.getHeight())) {
                    continue;
                }
                float scale = (float) TARGET_TEXT_HEIGHT / Math.max(box.height(), 1);
                Bitmap cropped = Bitmap.createBitmap(photo, crop.left, crop.top, crop.width(), crop.height());
                Bitmap enlarged = Bitmap.createScaledBitmap(cropped,
                        Math.round(crop.width() * scale), Math.round(crop.height() * scale), true);
                if (cropped != enlarged) {
                    cropped.recycle();
                }
                try {
                    for (Text.TextBlock reread : recognize(enlarged).getTextBlocks()) {
                        for (Text.Line rereadLine : reread.getLines()) {
                            texts.put(toJSON(rereadLine.getText(), toPhoto(rereadLine.getBoundingBox(), crop, scale)));
                        }
                    }
                } finally {
                    enlarged.recycle();
                }
            }
        }
    }

    private Text recognize(Bitmap bitmap) throws Exception {
        return Tasks.await(getRecognizer().process(InputImage.fromBitmap(bitmap, 0)));
    }

    // the photo rotated upright, as its EXIF orientation says
    private Bitmap decodeUpright(Uri uri) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        try (InputStream in = open(uri)) {
            BitmapFactory.decodeStream(in, null, bounds);
        }
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inSampleSize = 1;
        while (Math.max(bounds.outWidth, bounds.outHeight) / options.inSampleSize > MAX_SIDE) {
            options.inSampleSize *= 2;
        }
        Bitmap bitmap;
        try (InputStream in = open(uri)) {
            bitmap = BitmapFactory.decodeStream(in, null, options);
        }
        if (bitmap == null) {
            throw new IOException("Cannot decode " + uri);
        }

        int degrees = getRotationDegrees(uri);
        if (degrees == 0) {
            return bitmap;
        }
        Matrix matrix = new Matrix();
        matrix.postRotate(degrees);
        Bitmap rotated = Bitmap.createBitmap(bitmap, 0, 0, bitmap.getWidth(), bitmap.getHeight(), matrix, true);
        if (rotated != bitmap) {
            bitmap.recycle();
        }
        return rotated;
    }

    private int getRotationDegrees(Uri uri) {
        try {
            ExifInterface exif;
            if ("file".equals(uri.getScheme())) {
                exif = new ExifInterface(uri.getPath());
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                try (InputStream in = open(uri)) {
                    exif = new ExifInterface(in);
                }
            } else {
                return 0;
            }
            switch (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
                case ExifInterface.ORIENTATION_ROTATE_90:
                    return 90;
                case ExifInterface.ORIENTATION_ROTATE_180:
                    return 180;
                case ExifInterface.ORIENTATION_ROTATE_270:
                    return 270;
                default:
                    return 0;
            }
        } catch (IOException e) {
            return 0;
        }
    }

    private InputStream open(Uri uri) throws IOException {
        InputStream in = cordova.getContext().getContentResolver().openInputStream(uri);
        if (in == null) {
            throw new IOException("Cannot open " + uri);
        }
        return in;
    }

    // a box on the enlarged crop, as a box on the photo
    private static Rect toPhoto(Rect box, Rect crop, float scale) {
        if (box == null) {
            return null;
        }
        return new Rect(crop.left + Math.round(box.left / scale), crop.top + Math.round(box.top / scale),
                crop.left + Math.round(box.right / scale), crop.top + Math.round(box.bottom / scale));
    }

    private synchronized TextRecognizer getRecognizer() {
        if (recognizer == null) {
            recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        }
        return recognizer;
    }

    @Override
    public void onDestroy() {
        if (recognizer != null) {
            recognizer.close();
        }
        super.onDestroy();
    }

    private static JSONObject toJSON(String text, Rect box) throws JSONException {
        JSONObject obj = new JSONObject();
        obj.put("text", text);
        if (box != null) {
            obj.put("left", box.left);
            obj.put("top", box.top);
            obj.put("right", box.right);
            obj.put("bottom", box.bottom);
        }
        return obj;
    }
}
