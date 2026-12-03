package com.vsavcare.kids.media

import android.app.Activity
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.hardware.camera2.CameraManager
import android.media.projection.MediaProjection
import android.os.Build
import android.os.IBinder
import com.vsavcare.kids.network.ControlPlaneClient
import org.json.JSONObject
import org.webrtc.AudioSource
import org.webrtc.Camera2Enumerator
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.ScreenCapturerAndroid
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoCapturer

/**
 * Live Media Plane for Android Child Agent:
 * - Screen Mirroring (MediaProjection + VirtualDisplay -> WebRTC)
 * - Remote Camera (Front/Rear Camera2 -> WebRTC + Flashlight toggle)
 * - One-Way Ambient Audio (Microphone -> WebRTC, never stored on cloud servers)
 *
 * Complies with Android 14+ foregroundServiceType="mediaProjection|camera|microphone"
 * and per-session MediaProjection consent.
 */
class LiveMediaService : Service() {

    companion object {
        const val EXTRA_KIND = "stream_kind"
        const val EXTRA_RESULT_CODE = "mp_result_code"
        const val EXTRA_RESULT_DATA = "mp_result_data"
    }

    private var eglBase: EglBase? = null
    private var factory: PeerConnectionFactory? = null
    private var peerConnection: PeerConnection? = null
    private var capturer: VideoCapturer? = null
    private var audioSource: AudioSource? = null

    override fun onCreate() {
        super.onCreate()
        ControlPlaneClient.onWebRtcSignalListener = { fromRole, sig ->
            if (fromRole == "parent") handleParentSignal(sig)
        }
        ControlPlaneClient.onCommandListener = { cmd, payload ->
            when (cmd) {
                "toggle_flashlight" -> setFlashlight(payload?.optBoolean("enabled", false) ?: false)
                "stop_stream" -> stopSelf()
            }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val kind = intent?.getStringExtra(EXTRA_KIND) ?: "audio_oneway"
        startForegroundWithType(kind)

        val resultCode = intent?.getIntExtra(EXTRA_RESULT_CODE, Activity.RESULT_CANCELED) ?: Activity.RESULT_CANCELED
        val resultData = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent?.getParcelableExtra(EXTRA_RESULT_DATA, Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent?.getParcelableExtra(EXTRA_RESULT_DATA)
        }

        initWebRtc(kind, resultCode, resultData)
        return START_NOT_STICKY
    }

    private fun startForegroundWithType(kind: String) {
        val channelId = "vsavcare_live_media"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager::class.java).createNotificationChannel(
                NotificationChannel(channelId, "VSAVCARE Live Safety Stream", NotificationManager.IMPORTANCE_LOW)
            )
        }
        val notif = Notification.Builder(this, channelId)
            .setContentTitle("VSAVCARE Live Context Active")
            .setContentText("Parent viewing $kind")
            .setSmallIcon(android.R.drawable.presence_video_online)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val fgsType = when (kind) {
                "screen" -> ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                "camera_front", "camera_rear" -> ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                else -> ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            }
            startForeground(1002, notif, fgsType)
        } else {
            startForeground(1002, notif)
        }
    }

    private fun initWebRtc(kind: String, mpResultCode: Int, mpData: Intent?) {
        eglBase = EglBase.create()
        PeerConnectionFactory.initialize(
            PeerConnectionFactory.InitializationOptions.builder(applicationContext).createInitializationOptions()
        )
        factory = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(eglBase!!.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(eglBase!!.eglBaseContext))
            .createPeerConnectionFactory()

        val iceServers = listOf(PeerConnection.IceServer.builder("stun:stun.l.google.com:19302").createIceServer())
        peerConnection = factory!!.createPeerConnection(iceServers, object : PeerConnection.Observer {
            override fun onIceCandidate(candidate: IceCandidate) {
                ControlPlaneClient.sendWebRtcSignal(applicationContext, JSONObject().apply {
                    put("candidate", JSONObject().apply {
                        put("candidate", candidate.sdp)
                        put("sdpMid", candidate.sdpMid)
                        put("sdpMLineIndex", candidate.sdpMLineIndex)
                    })
                })
            }
            override fun onSignalingChange(p0: PeerConnection.SignalingState?) {}
            override fun onIceConnectionChange(p0: PeerConnection.IceConnectionState?) {}
            override fun onIceConnectionReceivingChange(p0: Boolean) {}
            override fun onIceGatheringChange(p0: PeerConnection.IceGatheringState?) {}
            override fun onIceCandidatesRemoved(p0: Array<out IceCandidate>?) {}
            override fun onAddStream(p0: org.webrtc.MediaStream?) {}
            override fun onRemoveStream(p0: org.webrtc.MediaStream?) {}
            override fun onDataChannel(p0: org.webrtc.DataChannel?) {}
            override fun onRenegotiationNeeded() {}
        })

        // Attach audio track
        audioSource = factory!!.createAudioSource(MediaConstraints())
        val audioTrack = factory!!.createAudioTrack("vsav_audio", audioSource)
        peerConnection?.addTrack(audioTrack)

        // Attach video track for screen mirroring or camera
        if (kind == "screen" && mpResultCode == Activity.RESULT_OK && mpData != null) {
            capturer = ScreenCapturerAndroid(mpData, object : MediaProjection.Callback() {})
        } else if (kind == "camera_front" || kind == "camera_rear") {
            val enumerator = Camera2Enumerator(this)
            val camName = enumerator.deviceNames.firstOrNull {
                if (kind == "camera_front") enumerator.isFrontFacing(it) else enumerator.isBackFacing(it)
            }
            capturer = camName?.let { enumerator.createCapturer(it, null) }
        }

        capturer?.let { cap ->
            val helper = SurfaceTextureHelper.create("WebRtcCapture", eglBase!!.eglBaseContext)
            val videoSource = factory!!.createVideoSource(cap.isScreencast)
            cap.initialize(helper, applicationContext, videoSource.capturerObserver)
            cap.startCapture(720, 1280, 24)
            val videoTrack = factory!!.createVideoTrack("vsav_video", videoSource)
            peerConnection?.addTrack(videoTrack)
        }
    }

    private fun handleParentSignal(sig: JSONObject) {
        val pc = peerConnection ?: return
        val sdpObj = sig.optJSONObject("sdp")
        if (sdpObj != null) {
            val sdp = SessionDescription(
                SessionDescription.Type.fromCanonicalForm(sdpObj.getString("type")),
                sdpObj.getString("sdp")
            )
            pc.setRemoteDescription(SimpleSdpObserver {
                pc.createAnswer(SimpleSdpObserver { answer ->
                    pc.setLocalDescription(SimpleSdpObserver {}, answer)
                    ControlPlaneClient.sendWebRtcSignal(applicationContext, JSONObject().apply {
                        put("sdp", JSONObject().apply {
                            put("type", answer.type.canonicalForm())
                            put("sdp", answer.description)
                        })
                    })
                }, MediaConstraints())
            }, sdp)
        } else {
            sig.optJSONObject("candidate")?.let { c ->
                pc.addIceCandidate(IceCandidate(c.getString("sdpMid"), c.getInt("sdpMLineIndex"), c.getString("candidate")))
            }
        }
    }

    private fun setFlashlight(enabled: Boolean) {
        try {
            val cm = getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val rearId = cm.cameraIdList.firstOrNull() ?: return
            cm.setTorchMode(rearId, enabled)
        } catch (_: Exception) {
        }
    }

    override fun onDestroy() {
        capturer?.stopCapture()
        capturer?.dispose()
        audioSource?.dispose()
        peerConnection?.close()
        factory?.dispose()
        eglBase?.release()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private class SimpleSdpObserver(val onDone: ((SessionDescription) -> Unit)? = null) : SdpObserver {
        override fun onCreateSuccess(sdp: SessionDescription) { onDone?.invoke(sdp) }
        override fun onSetSuccess() { onDone?.invoke(SessionDescription(SessionDescription.Type.ANSWER, "")) }
        override fun onCreateFailure(err: String?) {}
        override fun onSetFailure(err: String?) {}
    }
}
