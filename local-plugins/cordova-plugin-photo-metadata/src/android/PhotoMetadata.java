package org.parkingviolation.photometadata;

import android.Manifest;
import android.app.Activity;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;

import org.apache.cordova.CallbackContext;
import org.apache.cordova.CordovaPlugin;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Picks a photo with the system photo picker and returns a copy of the original file,
 * with its EXIF metadata (date and GPS location) intact.
 *
 * Android removes the GPS location from photos given to apps, unless the app holds
 * ACCESS_MEDIA_LOCATION and asks MediaStore for the original file (setRequireOriginal).
 */
public class PhotoMetadata extends CordovaPlugin {
    private static final int PICK_REQUEST = 7301;
    private static final int PERMISSION_REQUEST = 7302;

    private CallbackContext callbackContext;

    @Override
    public boolean execute(String action, JSONArray args, CallbackContext callbackContext) {
        if (!"pickPhoto".equals(action)) {
            return false;
        }
        this.callbackContext = callbackContext;

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                !cordova.hasPermission(Manifest.permission.ACCESS_MEDIA_LOCATION)) {
            cordova.requestPermission(this, PERMISSION_REQUEST, Manifest.permission.ACCESS_MEDIA_LOCATION);
        } else {
            openPicker();
        }
        return true;
    }

    @Override
    public void onRequestPermissionResult(int requestCode, String[] permissions, int[] grantResults) {
        if (requestCode == PERMISSION_REQUEST) {
            // if denied, the photo is still picked, just without its location
            openPicker();
        }
    }

    private void openPicker() {
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.setType("image/*");
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        cordova.startActivityForResult(this, intent, PICK_REQUEST);
    }

    @Override
    public void onActivityResult(int requestCode, int resultCode, Intent intent) {
        if (requestCode != PICK_REQUEST || callbackContext == null) {
            return;
        }
        if (resultCode != Activity.RESULT_OK || intent == null || intent.getData() == null) {
            callbackContext.error("cancelled");
            return;
        }

        final Uri uri = intent.getData();
        final CallbackContext callback = callbackContext;
        cordova.getThreadPool().execute(() -> {
            try {
                JSONObject result = new JSONObject();
                result.put("uri", Uri.fromFile(copyToCache(uri)).toString());
                String name = getDisplayName(uri);
                result.put("name", name != null ? name : JSONObject.NULL);
                callback.success(result);
            } catch (IOException | JSONException e) {
                callback.error("Error reading photo: " + e.getMessage());
            }
        });
    }

    @Override
    public void onRestoreStateForActivityResult(Bundle state, CallbackContext callbackContext) {
        this.callbackContext = callbackContext;
    }

    // original file name, ex: IMG_20240131_101500.jpg, which may contain the date the photo was taken
    private String getDisplayName(Uri uri) {
        try (Cursor cursor = cordova.getActivity().getContentResolver()
                .query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                return cursor.getString(0);
            }
        } catch (Exception e) {
            // the name is optional
        }
        return null;
    }

    private File copyToCache(Uri uri) throws IOException {
        ContentResolver resolver = cordova.getActivity().getContentResolver();

        String extension = MimeTypeMap.getSingleton().getExtensionFromMimeType(resolver.getType(uri));
        File file = new File(cordova.getActivity().getCacheDir(),
                "picked_" + System.currentTimeMillis() + "." + (extension != null ? extension : "jpg"));

        try (InputStream in = openOriginal(resolver, uri); OutputStream out = new FileOutputStream(file)) {
            byte[] buffer = new byte[16 * 1024];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
        }
        return file;
    }

    private InputStream openOriginal(ContentResolver resolver, Uri uri) throws IOException {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                cordova.hasPermission(Manifest.permission.ACCESS_MEDIA_LOCATION)) {
            // photo picker uris end with the MediaStore id of the photo, whose original keeps the location
            try {
                Uri mediaUri = ContentUris.withAppendedId(
                        MediaStore.Images.Media.EXTERNAL_CONTENT_URI, Long.parseLong(uri.getLastPathSegment()));
                InputStream in = resolver.openInputStream(MediaStore.setRequireOriginal(mediaUri));
                if (in != null) {
                    return in;
                }
            } catch (Exception e) {
                // not a photo picker uri, or no access to it in MediaStore
            }
            try {
                InputStream in = resolver.openInputStream(MediaStore.setRequireOriginal(uri));
                if (in != null) {
                    return in;
                }
            } catch (Exception e) {
                // not a MediaStore uri, ex: from a file manager
            }
        }
        InputStream in = resolver.openInputStream(uri);
        if (in == null) {
            throw new IOException("Cannot open " + uri);
        }
        return in;
    }
}
