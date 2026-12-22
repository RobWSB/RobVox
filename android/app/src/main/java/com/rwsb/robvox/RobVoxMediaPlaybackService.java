package com.rwsb.robvox;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

/**
 * RobVox — Foreground Media Playback Service
 *
 * Keeps audio narration running smoothly when the app is minimized or the
 * screen is locked on Android phones and tablets, exposing lock-screen and
 * notification shade media controls (Previous, Play/Pause, Next).
 */
public class RobVoxMediaPlaybackService extends Service {
    public static final String ACTION_SYNC_STATE = "com.rwsb.robvox.action.SYNC_STATE";
    public static final String ACTION_MEDIA_CONTROL = "com.rwsb.robvox.action.MEDIA_CONTROL";
    public static final String ACTION_NOTIFY_PREV = "com.rwsb.robvox.action.NOTIFY_PREV";
    public static final String ACTION_NOTIFY_TOGGLE = "com.rwsb.robvox.action.NOTIFY_TOGGLE";
    public static final String ACTION_NOTIFY_NEXT = "com.rwsb.robvox.action.NOTIFY_NEXT";
    public static final String ACTION_NOTIFY_STOP = "com.rwsb.robvox.action.NOTIFY_STOP";

    public static final String EXTRA_TITLE = "extra_title";
    public static final String EXTRA_SUBTITLE = "extra_subtitle";
    public static final String EXTRA_IS_PLAYING = "extra_is_playing";
    public static final String EXTRA_CONTROL_ACTION = "extra_control_action";

    private static final String CHANNEL_ID = "robvox_narration_playback";
    private static final int NOTIFICATION_ID = 6042;
    private static final long WAKE_LOCK_TIMEOUT_MS = 6L * 60L * 60L * 1000L; // 6 hours max safety guard

    private MediaSession mediaSession;
    private PowerManager.WakeLock cpuWakeLock;
    private String currentTitle = "RobVox";
    private String currentSubtitle = "Narração em andamento";
    private boolean currentlyPlaying = false;

    @Override
    public void onCreate() {
        super.onCreate();
        ensureNotificationChannel();
        initMediaSession();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) {
            return START_NOT_STICKY;
        }

        String action = intent.getAction();
        if (ACTION_NOTIFY_PREV.equals(action)) {
            broadcastControlToApp("previous");
            return START_STICKY;
        }
        if (ACTION_NOTIFY_TOGGLE.equals(action)) {
            broadcastControlToApp(currentlyPlaying ? "pause" : "play");
            return START_STICKY;
        }
        if (ACTION_NOTIFY_NEXT.equals(action)) {
            broadcastControlToApp("next");
            return START_STICKY;
        }
        if (ACTION_NOTIFY_STOP.equals(action)) {
            broadcastControlToApp("stop");
            stopSelfCleanly();
            return START_NOT_STICKY;
        }

        // Default / ACTION_SYNC_STATE
        String nextTitle = intent.getStringExtra(EXTRA_TITLE);
        String nextSubtitle = intent.getStringExtra(EXTRA_SUBTITLE);
        currentlyPlaying = intent.getBooleanExtra(EXTRA_IS_PLAYING, false);

        if (nextTitle != null && !nextTitle.trim().isEmpty()) {
            currentTitle = nextTitle.trim();
        }
        if (nextSubtitle != null && !nextSubtitle.trim().isEmpty()) {
            currentSubtitle = nextSubtitle.trim();
        } else {
            currentSubtitle = currentlyPlaying ? "Narrando em segundo plano" : "Narração pausada";
        }

        updateCpuWakeLock(currentlyPlaying);
        updateMediaSessionState();
        promoteForegroundNotification();

        return START_STICKY;
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        releaseCpuWakeLock();
        if (mediaSession != null) {
            mediaSession.setActive(false);
            mediaSession.release();
            mediaSession = null;
        }
        super.onDestroy();
    }

    private void initMediaSession() {
        mediaSession = new MediaSession(this, "RobVoxNarrationSession");
        mediaSession.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                broadcastControlToApp("play");
            }

            @Override
            public void onPause() {
                broadcastControlToApp("pause");
            }

            @Override
            public void onSkipToPrevious() {
                broadcastControlToApp("previous");
            }

            @Override
            public void onSkipToNext() {
                broadcastControlToApp("next");
            }

            @Override
            public void onStop() {
                broadcastControlToApp("stop");
                stopSelfCleanly();
            }
        });
        mediaSession.setActive(true);
    }

    private void updateMediaSessionState() {
        if (mediaSession == null) return;

        MediaMetadata metadata = new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, currentTitle)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, currentSubtitle)
            .putString(MediaMetadata.METADATA_KEY_ALBUM, "RobVox")
            .build();
        mediaSession.setMetadata(metadata);

        long supportedActions = PlaybackState.ACTION_PLAY
            | PlaybackState.ACTION_PAUSE
            | PlaybackState.ACTION_PLAY_PAUSE
            | PlaybackState.ACTION_SKIP_TO_PREVIOUS
            | PlaybackState.ACTION_SKIP_TO_NEXT
            | PlaybackState.ACTION_STOP;

        int state = currentlyPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED;
        PlaybackState playbackState = new PlaybackState.Builder()
            .setActions(supportedActions)
            .setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, currentlyPlaying ? 1.0f : 0.0f)
            .build();
        mediaSession.setPlaybackState(playbackState);
    }

    private void ensureNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;

        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Narração em segundo plano",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Mantém a leitura em voz alta ativa com a tela bloqueada.");
        channel.setShowBadge(false);
        channel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        manager.createNotificationChannel(channel);
    }

    private PendingIntent createServiceActionIntent(String action, int requestCode) {
        Intent intent = new Intent(this, RobVoxMediaPlaybackService.class);
        intent.setAction(action);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getService(this, requestCode, intent, flags);
    }

    private PendingIntent createOpenAppIntent() {
        Intent intent = new Intent(this, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(this, 100, intent, flags);
    }

    @SuppressWarnings("deprecation")
    private Notification buildPlaybackNotification() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? new Notification.Builder(this, CHANNEL_ID)
            : new Notification.Builder(this);

        Notification.MediaStyle mediaStyle = new Notification.MediaStyle()
            .setShowActionsInCompactView(0, 1, 2);
        if (mediaSession != null) {
            mediaStyle.setMediaSession(mediaSession.getSessionToken());
        }

        int playPauseIcon = currentlyPlaying
            ? android.R.drawable.ic_media_pause
            : android.R.drawable.ic_media_play;
        String playPauseLabel = currentlyPlaying ? "Pausar" : "Ouvir";

        builder
            .setSmallIcon(android.R.drawable.ic_lock_silent_mode_off)
            .setContentTitle(currentTitle)
            .setContentText(currentSubtitle)
            .setContentIntent(createOpenAppIntent())
            .setOngoing(currentlyPlaying)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setStyle(mediaStyle)
            .addAction(
                new Notification.Action.Builder(
                    android.R.drawable.ic_media_previous,
                    "Anterior",
                    createServiceActionIntent(ACTION_NOTIFY_PREV, 101)
                ).build()
            )
            .addAction(
                new Notification.Action.Builder(
                    playPauseIcon,
                    playPauseLabel,
                    createServiceActionIntent(ACTION_NOTIFY_TOGGLE, 102)
                ).build()
            )
            .addAction(
                new Notification.Action.Builder(
                    android.R.drawable.ic_media_next,
                    "Próxima",
                    createServiceActionIntent(ACTION_NOTIFY_NEXT, 103)
                ).build()
            );

        return builder.build();
    }

    private void promoteForegroundNotification() {
        Notification notification = buildPlaybackNotification();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }

    private void updateCpuWakeLock(boolean active) {
        if (active) {
            if (cpuWakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    cpuWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "RobVox:NarrationWakeLock");
                    cpuWakeLock.setReferenceCounted(false);
                }
            }
            if (cpuWakeLock != null && !cpuWakeLock.isHeld()) {
                cpuWakeLock.acquire(WAKE_LOCK_TIMEOUT_MS);
            }
        } else {
            releaseCpuWakeLock();
        }
    }

    private void releaseCpuWakeLock() {
        if (cpuWakeLock != null && cpuWakeLock.isHeld()) {
            try {
                cpuWakeLock.release();
            } catch (RuntimeException ignored) {
                // Already released
            }
        }
    }

    private void broadcastControlToApp(String controlAction) {
        Intent intent = new Intent(ACTION_MEDIA_CONTROL);
        intent.setPackage(getPackageName());
        intent.putExtra(EXTRA_CONTROL_ACTION, controlAction);
        sendBroadcast(intent);
    }

    private void stopSelfCleanly() {
        releaseCpuWakeLock();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE);
        } else {
            stopForeground(true);
        }
        stopSelf();
    }
}
