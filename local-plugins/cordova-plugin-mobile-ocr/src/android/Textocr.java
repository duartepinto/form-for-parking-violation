package com.neutrinos.ocrplugin;

import android.graphics.Rect;
import android.net.Uri;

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

public class Textocr extends CordovaPlugin {
    private TextRecognizer recognizer;

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext) {
        if (!action.equals("recText")) {
            return false;
        }
        cordova.getThreadPool().execute(() -> {
            try {
                // fromFilePath rotates the photo upright, as its EXIF orientation says
                InputImage image = InputImage.fromFilePath(cordova.getContext(), Uri.parse(args.getString(0)));
                Text text = Tasks.await(getRecognizer().process(image));

                JSONArray texts = new JSONArray();
                for (Text.TextBlock block : text.getTextBlocks()) {
                    for (Text.Line line : block.getLines()) {
                        texts.put(toJSON(line.getText(), line.getBoundingBox()));
                    }
                }
                for (Text.TextBlock block : text.getTextBlocks()) {
                    texts.put(toJSON(block.getText(), block.getBoundingBox()));
                }

                JSONObject result = new JSONObject();
                result.put("width", image.getWidth());
                result.put("height", image.getHeight());
                result.put("texts", texts);
                callbackContext.success(result);
            } catch (Exception | OutOfMemoryError e) {
                callbackContext.error(String.valueOf(e.getMessage()));
            }
        });
        return true;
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
