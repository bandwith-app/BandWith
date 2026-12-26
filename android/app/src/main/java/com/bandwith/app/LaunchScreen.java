package com.bandwith.app;

import android.app.Activity;
import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.view.ViewParent;
import android.view.ViewTreeObserver;
import android.view.Window;
import android.webkit.WebView;

import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Hands Android's launch screen over to the splash in index.html, which starts
 * from the same picture. The SplashScreen plugin decides when the launch screen
 * may leave, but the system takes it away later, seconds later on a slow phone,
 * and the page cannot tell: its pieces were flying in underneath, unseen. Here
 * the launch screen leaves once the page is drawn behind it, and then the page
 * is told (window.__bwSplash.shown).
 */
final class LaunchScreen {
    private static final String SHOWN = "window.__bwSplash&&window.__bwSplash.shown&&window.__bwSplash.shown()";

    /** The launch screen's and the splash's black. */
    private static final int BLACK = Color.parseColor("#050505");

    /** The page has asked for the navigation buttons' veil back. */
    private static boolean over = false;

    private final BridgeActivity activity;
    private boolean told = false;

    LaunchScreen(BridgeActivity activity) {
        this.activity = activity;
    }

    /** After super.onCreate(): this listener takes the place of the plugin's own fade. */
    void handOver() {
        over = false;
        dark();
        if (activity.getBridge() == null || activity.getBridge().getWebView() == null) return;
        final WebView page = activity.getBridge().getWebView();
        // Where the page doesn't reach under the bars (BackdropPlugin) the window's white showed
        // above and below the splash until the page's script ran.
        final ViewParent around = page.getParent();
        if (around instanceof View) ((View) around).setBackgroundColor(BLACK);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            SplashScreen.installSplashScreen(activity).setOnExitAnimationListener((screen) -> leave(page, screen));
        }
        // Nothing is drawn while the launch screen is up. Before Android 12 the first drawing is
        // the end of it; later versions may start the app without one (from a notification).
        final long wait = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? 2000 : 150;
        final View root = activity.getWindow().getDecorView();
        root.getViewTreeObserver().addOnDrawListener(new ViewTreeObserver.OnDrawListener() {
            private boolean drawn = false;

            @Override
            public void onDraw() {
                if (drawn) return;
                drawn = true;
                root.post(() -> root.getViewTreeObserver().removeOnDrawListener(this));
                root.postDelayed(() -> tell(page), wait);
            }
        });
    }

    private void leave(WebView page, SplashScreenViewProvider screen) {
        // The theme's own bars come back as the launch screen leaves: its veil, its dark icons.
        if (!over) dark();
        final boolean[] left = { false };
        final Runnable go = () -> {
            if (left[0]) return;
            left[0] = true;
            screen.remove();
            tell(page);
        };
        page.postVisualStateCallback(0, new WebView.VisualStateCallback() {
            @Override
            public void onComplete(long id) {
                // Ready for the next drawing: the one after it has it on screen.
                page.postOnAnimation(() -> page.postOnAnimation(go));
            }
        });
        page.postDelayed(go, 400);
    }

    private void tell(WebView page) {
        if (told) return;
        told = true;
        page.evaluateJavascript(SHOWN, null);
    }

    /** The splash is over: back to the app's usual navigation bar. */
    static void over(Activity activity) {
        over = true;
        veil(activity, true);
    }

    /** Light icons and no veil, on the splash's black. */
    private void dark() {
        final Window window = activity.getWindow();
        final WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(false);
        bars.setAppearanceLightNavigationBars(false);
        veil(activity, false);
    }

    private static void veil(Activity activity, boolean on) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) activity.getWindow().setNavigationBarContrastEnforced(on);
    }
}
