package com.bandwith.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;

import androidx.core.content.FileProvider;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

/**
 * Opens a file the app made (a quote, contract or rider PDF) in the app the
 * person uses to view that kind of file, like tapping it in Files.
 *
 * JS (src/lib/nativeFiles.ts, openFile): open({ path, mimeType }) where
 * `path` is the file:// URI Filesystem.writeFile returned for a file in the
 * app cache. Rejects with NOT_FOUND (no such file, or outside the cache) or
 * NO_APP (nothing can view it): the page then hands the file to the share
 * sheet instead.
 */
@CapacitorPlugin(name = "BwFileOpener")
public class FileOpenerPlugin extends Plugin {

    @PluginMethod
    public void open(PluginCall call) {
        Activity activity = getActivity();
        String path = call.getString("path", "");
        String mime = call.getString("mimeType", "application/pdf");
        if (activity == null || path == null || path.isEmpty()) {
            call.reject("Nothing to open", "NOT_FOUND");
            return;
        }
        try {
            Uri given = Uri.parse(path);
            File file = new File(given.getPath() != null ? given.getPath() : path).getCanonicalFile();
            File cache = activity.getCacheDir().getCanonicalFile();
            // Only files this app wrote to its own cache are handed out.
            if (!file.isFile() || !file.getPath().startsWith(cache.getPath() + File.separator)) {
                call.reject("File not found", "NOT_FOUND");
                return;
            }
            Uri uri = FileProvider.getUriForFile(activity, activity.getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, mime)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
            call.resolve();
        } catch (ActivityNotFoundException e) {
            call.reject("No app can open this file", "NO_APP", e);
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()), "NOT_FOUND", e);
        }
    }
}
