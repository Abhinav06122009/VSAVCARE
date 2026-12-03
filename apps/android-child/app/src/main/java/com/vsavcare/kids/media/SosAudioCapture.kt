package com.vsavcare.kids.media

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.MediaRecorder
import android.os.Build
import android.util.Base64
import androidx.core.content.ContextCompat
import java.io.File

/**
 * Captures up to 30 seconds of ambient AAC audio for SOS Emergency alerts.
 */
object SosAudioCapture {
    fun captureAmbientClipAsync(
        context: Context,
        durationSeconds: Int = 10,
        onComplete: (audioBase64: String?, actualSeconds: Int) -> Unit
    ) {
        val hasMic = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (!hasMic) {
            onComplete(null, 0)
            return
        }

        Thread {
            val outFile = File(context.cacheDir, "sos_${System.currentTimeMillis()}.m4a")
            var recorder: MediaRecorder? = null
            try {
                recorder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    MediaRecorder(context)
                } else {
                    @Suppress("DEPRECATION")
                    MediaRecorder()
                }
                recorder.apply {
                    setAudioSource(MediaRecorder.AudioSource.MIC)
                    setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                    setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                    setAudioEncodingBitRate(64_000)
                    setAudioSamplingRate(22_050)
                    setOutputFile(outFile.absolutePath)
                    prepare()
                    start()
                }
                val secs = durationSeconds.coerceIn(5, 30)
                Thread.sleep(secs * 1000L)
                recorder.stop()
                recorder.release()
                recorder = null

                val bytes = outFile.readBytes()
                outFile.delete()
                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                onComplete(b64, secs)
            } catch (_: Exception) {
                try {
                    recorder?.release()
                } catch (_: Exception) {
                }
                outFile.delete()
                onComplete(null, 0)
            }
        }.start()
    }
}
