package com.rwsb.robvox;

import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/**
 * RobVox — Capacitor Android MainActivity
 *
 * Configures:
 * 1. Edge-to-edge Sticky Immersive Mode (hides status bar & navigation bar;
 *    edge swipe reveals system bars transiently and auto-hides them again).
 * 2. Zero-permission JS bridge (`window.RobVoxNativeDisplay`) allowing the WebView
 *    to toggle `WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON` while reading
 *    PDFs/books or playing TTS narration, releasing cleanly when paused/minimized.
 */
public class MainActivity extends BridgeActivity {
    private static final String JS_BRIDGE_NAME = "RobVoxNativeDisplay";

    private volatile boolean immersiveEnabled = true;
    private volatile boolean keepScreenOnRequested = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        configureDisplayCutoutAndEdgeToEdge();
        applyStickyImmersiveMode();
        attachNativeDisplayBridge();
    }

    @Override
    public void onResume() {
        super.onResume();
        if (immersiveEnabled) {
            applyStickyImmersiveMode();
        }
        applyKeepScreenOnFlag(keepScreenOnRequested);
    }

    @Override
    public void onPause() {
        // Always release FLAG_KEEP_SCREEN_ON when app is minimized or backgrounded
        applyKeepScreenOnFlag(false);
        super.onPause();
    }

    @Override
    public void onDestroy() {
        keepScreenOnRequested = false;
        applyKeepScreenOnFlag(false);
        super.onDestroy();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus && immersiveEnabled) {
            applyStickyImmersiveMode();
        }
    }

    private void configureDisplayCutoutAndEdgeToEdge() {
        Window window = getWindow();
        if (window == null) return;

        WindowCompat.setDecorFitsSystemWindows(window, false);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = window.getAttributes();
            lp.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(lp);
        }
    }

    private void applyStickyImmersiveMode() {
        Window window = getWindow();
        if (window == null) return;
        View decorView = window.getDecorView();
        if (decorView == null) return;

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            );
            controller.hide(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void showSystemBars() {
        Window window = getWindow();
        if (window == null) return;
        View decorView = window.getDecorView();
        if (decorView == null) return;

        WindowInsetsControllerCompat controller =
            WindowCompat.getInsetsController(window, decorView);
        if (controller != null) {
            controller.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    private void applyKeepScreenOnFlag(boolean keepOn) {
        Window window = getWindow();
        if (window == null) return;

        if (keepOn) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        } else {
            window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        }
    }

    private void attachNativeDisplayBridge() {
        if (getBridge() == null) return;
        WebView webView = getBridge().getWebView();
        if (webView == null) return;

        webView.addJavascriptInterface(new RobVoxNativeDisplayInterface(), JS_BRIDGE_NAME);
    }

    private final class RobVoxNativeDisplayInterface {
        @JavascriptInterface
        public void setKeepScreenOn(final boolean keepOn) {
            keepScreenOnRequested = keepOn;
            runOnUiThread(() -> applyKeepScreenOnFlag(keepOn));
        }

        @JavascriptInterface
        public void setImmersiveMode(final boolean enabled) {
            immersiveEnabled = enabled;
            runOnUiThread(() -> {
                if (enabled) {
                    applyStickyImmersiveMode();
                } else {
                    showSystemBars();
                }
            });
        }
    }
}
