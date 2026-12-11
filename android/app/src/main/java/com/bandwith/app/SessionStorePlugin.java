package com.bandwith.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * BwSession (src/lib/nativeSessionStorage.ts): the sign-in session, kept out
 * of the web view's localStorage (offline phase 1). Measured on the emulator
 * (12-11): a localStorage write, and a SharedPreferences apply(), made just
 * before the app is closed can be lost; the sign-in library rotates the
 * refresh token on every refresh, so the spent one came back and the server
 * ended the session. Here every write is on disk when the call returns
 * (commit()), encrypted with an AES key that never leaves the Android
 * Keystore. The app has backups off (AndroidManifest), so it stays on this
 * device.
 */
@CapacitorPlugin(name = "BwSession")
public class SessionStorePlugin extends Plugin {
    private static final String PREFS = "bw_session";
    private static final String KEY_ALIAS = "bw_session_key";
    private static final String KEYSTORE = "AndroidKeyStore";
    private static final int IV_BYTES = 12;

    private SharedPreferences prefs() {
        return getContext().getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static SecretKey key() throws Exception {
        KeyStore ks = KeyStore.getInstance(KEYSTORE);
        ks.load(null);
        if (ks.containsAlias(KEY_ALIAS)) {
            return ((KeyStore.SecretKeyEntry) ks.getEntry(KEY_ALIAS, null)).getSecretKey();
        }
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE);
        gen.init(new KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build());
        return gen.generateKey();
    }

    private static String encrypt(String plain) throws Exception {
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, key());
        byte[] iv = c.getIV();
        byte[] body = c.doFinal(plain.getBytes(StandardCharsets.UTF_8));
        byte[] out = new byte[iv.length + body.length];
        System.arraycopy(iv, 0, out, 0, iv.length);
        System.arraycopy(body, 0, out, iv.length, body.length);
        return Base64.encodeToString(out, Base64.NO_WRAP);
    }

    private static String decrypt(String stored) throws Exception {
        byte[] all = Base64.decode(stored, Base64.NO_WRAP);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, all, 0, IV_BYTES));
        return new String(c.doFinal(all, IV_BYTES, all.length - IV_BYTES), StandardCharsets.UTF_8);
    }

    @PluginMethod
    public void get(PluginCall call) {
        String k = call.getString("key");
        if (k == null) { call.reject("key required"); return; }
        String stored = prefs().getString(k, null);
        JSObject ret = new JSObject();
        if (stored == null) {
            ret.put("value", null);
            call.resolve(ret);
            return;
        }
        try {
            ret.put("value", decrypt(stored));
            call.resolve(ret);
        } catch (Exception e) {
            // Unreadable (key gone after a reset): reported, so the app uses what else it has.
            call.reject("Could not read the session", e);
        }
    }

    @PluginMethod
    public void set(PluginCall call) {
        String k = call.getString("key");
        String v = call.getString("value");
        if (k == null || v == null) { call.reject("key and value required"); return; }
        try {
            if (prefs().edit().putString(k, encrypt(v)).commit()) call.resolve();
            else call.reject("Could not store the session");
        } catch (Exception e) {
            call.reject("Could not store the session", e);
        }
    }

    @PluginMethod
    public void remove(PluginCall call) {
        String k = call.getString("key");
        if (k == null) { call.reject("key required"); return; }
        if (prefs().edit().remove(k).commit()) call.resolve();
        else call.reject("Could not remove the session");
    }
}
