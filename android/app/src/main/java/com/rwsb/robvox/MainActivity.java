package com.rwsb.robvox;

import android.annotation.SuppressLint;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

/**
 * RobVox — Capacitor Android MainActivity
 *
 * 1. Sticky Immersive Fullscreen Mode for Android phones and tablets:
 *    hides status bar, navigation bar, and tablet taskbar via WindowInsetsControllerCompat
 *    with BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE (plus legacy fallback on API < 30).
 * 2. Background & Lock-Screen Media Playback bridge:
 *    controls RobVoxMediaPlaybackService (Foreground Service + MediaSession) and forwards
 *    lock-screen/notification actions back to the WebView.
 * 3. Battery optimization shortcut + safe HTTPS APK download trigger.
 */
public class MainActivity extends BridgeActivity {
    private static final String JS_BRIDGE_NAME = "RobVoxNativeDisplay";

    private volatile boolean immersiveEnabled = true;
    private volatile boolean keepScreenOnRequested = false;
    private boolean mediaReceiverRegistered = false;

    private final BroadcastReceiver mediaControlReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (intent == null) return;
            String action = intent.getStringExtra(RobVoxMediaPlaybackService.EXTRA_CONTROL_ACTION);
            if (action == null || action.isEmpty()) return;
            dispatchMediaControlToWebView(action);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        configureDisplayCutoutAndEdgeToEdge();
        applyStickyImmersiveMode();
        attachNativeDisplayBridge();
        registerMediaControlReceiver();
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
        // Release FLAG_KEEP_SCREEN_ON when app is minimized/locked (Foreground Service
        // holds PARTIAL_WAKE_LOCK separately while audio narration is playing).
        applyKeepScreenOnFlag(false);
        super.onPause();
    }

    @Override
    public void onDestroy() {
        keepScreenOnRequested = false;
        applyKeepScreenOnFlag(false);
        unregisterMediaControlReceiver();
        super.onDestroy();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        if (immersiveEnabled) {
            applyStickyImmersiveMode();
        }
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

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
    }

    @SuppressWarnings("deprecation")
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

        // Legacy sticky immersive flags for older Android phones/tablets (API < 30)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
        }
    }

    @SuppressWarnings("deprecation")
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

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            decorView.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            );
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

    private void registerMediaControlReceiver() {
        if (mediaReceiverRegistered) return;
        IntentFilter filter = new IntentFilter(RobVoxMediaPlaybackService.ACTION_MEDIA_CONTROL);
        ContextCompat.registerReceiver(
            this,
            mediaControlReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        );
        mediaReceiverRegistered = true;
    }

    private void unregisterMediaControlReceiver() {
        if (!mediaReceiverRegistered) return;
        try {
            unregisterReceiver(mediaControlReceiver);
        } catch (IllegalArgumentException ignored) {
            // Receiver already unregistered
        } finally {
            mediaReceiverRegistered = false;
        }
    }

    private void dispatchMediaControlToWebView(final String action) {
        // Only allow strictly whitelisted control tokens
        if (!"play".equals(action)
            && !"pause".equals(action)
            && !"toggle".equals(action)
            && !"previous".equals(action)
            && !"next".equals(action)
            && !"stop".equals(action)) {
            return;
        }

        runOnUiThread(() -> {
            if (getBridge() == null) return;
            WebView webView = getBridge().getWebView();
            if (webView == null) return;
            String js = "window.dispatchEvent(new CustomEvent('robvox-native-media-action',{detail:{action:'"
                + action + "'}}));";
            webView.evaluateJavascript(js, null);
        });
    }

    private void syncForegroundMediaService(String title, String subtitle, boolean isPlaying) {
        Intent serviceIntent = new Intent(this, RobVoxMediaPlaybackService.class);
        serviceIntent.setAction(RobVoxMediaPlaybackService.ACTION_SYNC_STATE);
        serviceIntent.putExtra(RobVoxMediaPlaybackService.EXTRA_TITLE, title != null ? title : "RobVox");
        serviceIntent.putExtra(RobVoxMediaPlaybackService.EXTRA_SUBTITLE, subtitle != null ? subtitle : "");
        serviceIntent.putExtra(RobVoxMediaPlaybackService.EXTRA_IS_PLAYING, isPlaying);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(this, serviceIntent);
            } else {
                startService(serviceIntent);
            }
        } catch (RuntimeException ignored) {
            // Avoid crash if OS temporarily restricts background service start
        }
    }

    private void stopForegroundMediaService() {
        try {
            Intent serviceIntent = new Intent(this, RobVoxMediaPlaybackService.class);
            stopService(serviceIntent);
        } catch (RuntimeException ignored) {
            // Ignore if service was not running
        }
    }

    @SuppressLint("BatteryLife")
    private boolean launchBatteryOptimizationSettings() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return false;
        }
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(getPackageName())) {
                Intent directIntent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                directIntent.setData(Uri.parse("package:" + getPackageName()));
                startActivity(directIntent);
                return true;
            }
        } catch (RuntimeException ignored) {
            // Fallback to general battery optimization settings screen
        }

        try {
            Intent fallbackIntent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            startActivity(fallbackIntent);
            return true;
        } catch (RuntimeException ignored) {
            return false;
        }
    }

    private boolean checkIgnoringBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return true;
        }
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    private boolean openValidatedApkDownloadUrl(String url) {
        if (url == null) return false;
        String trimmed = url.trim();
        if (!trimmed.startsWith("https://")) {
            return false;
        }
        try {
            Uri uri = Uri.parse(trimmed);
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
            return true;
        } catch (RuntimeException ignored) {
            return false;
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

        @JavascriptInterface
        public void syncMediaSession(final String title, final String subtitle, final boolean isPlaying) {
            runOnUiThread(() -> syncForegroundMediaService(title, subtitle, isPlaying));
        }

        @JavascriptInterface
        public void stopMediaSession() {
            runOnUiThread(MainActivity.this::stopForegroundMediaService);
        }

        @JavascriptInterface
        public boolean openBatteryOptimizationSettings() {
            final boolean[] launched = { false };
            runOnUiThread(() -> launched[0] = launchBatteryOptimizationSettings());
            return true;
        }

        @JavascriptInterface
        public boolean isIgnoringBatteryOptimizations() {
            return checkIgnoringBatteryOptimizations();
        }

        @JavascriptInterface
        public boolean downloadAndOpenApk(final String url, final String fileName) {
            if (url == null || !url.trim().startsWith("https://")) {
                return false;
            }
            runOnUiThread(() -> openValidatedApkDownloadUrl(url));
            return true;
        }
    }
}
