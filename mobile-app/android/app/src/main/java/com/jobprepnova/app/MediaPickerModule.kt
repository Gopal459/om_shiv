package com.propira.app

import android.app.Activity
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.OpenableColumns
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.io.File
import java.io.FileOutputStream

class MediaPickerModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        private const val REQ_PICK_IMAGES = 9481
        private const val REQ_PICK_DOCUMENT = 9482
        private const val MAX_DIM = 1600
        private const val MAX_BYTES = 1_850_000L // ~1.85MB safe under 2MB server cap
        private const val MAX_DOC_BYTES = 9_800_000L // ~9.8MB safe under 10MB server cap
    }

    private var pendingPromise: Promise? = null
    private var maxSelection: Int = 10

    private val activityEventListener: ActivityEventListener =
        object : BaseActivityEventListener() {
            override fun onActivityResult(
                activity: Activity,
                requestCode: Int,
                resultCode: Int,
                data: Intent?
            ) {
                if (requestCode != REQ_PICK_IMAGES && requestCode != REQ_PICK_DOCUMENT) return
                val promise = pendingPromise ?: return
                pendingPromise = null

                if (resultCode != Activity.RESULT_OK || data == null) {
                    val res = Arguments.createMap()
                    res.putBoolean("didCancel", true)
                    promise.resolve(res)
                    return
                }

                if (requestCode == REQ_PICK_DOCUMENT) {
                    try {
                        val docUri = data.data
                        if (docUri == null) {
                            val res = Arguments.createMap()
                            res.putBoolean("didCancel", true)
                            promise.resolve(res)
                            return
                        }
                        val copied = copyDocumentUri(docUri)
                        if (copied == null) {
                            promise.reject("DOC_ERROR", "Unable to read selected file")
                            return
                        }
                        if (copied.first.length() > MAX_DOC_BYTES) {
                            copied.first.delete()
                            promise.reject("DOC_SIZE", "File exceeds 10MB limit.")
                            return
                        }
                        val assets = Arguments.createArray()
                        val map = Arguments.createMap()
                        map.putString("uri", Uri.fromFile(copied.first).toString())
                        map.putString("fileName", copied.first.name)
                        map.putString("type", copied.second)
                        map.putDouble("fileSize", copied.first.length().toDouble())
                        assets.pushMap(map)

                        val res = Arguments.createMap()
                        res.putBoolean("didCancel", false)
                        res.putArray("assets", assets)
                        promise.resolve(res)
                    } catch (e: Exception) {
                        promise.reject("DOC_ERROR", e.message ?: "Failed to read file", e)
                    }
                    return
                }

                try {
                    val uris = mutableListOf<Uri>()
                    val clipData = data.clipData
                    if (clipData != null && clipData.itemCount > 0) {
                        val count = minOf(clipData.itemCount, maxSelection)
                        for (i in 0 until count) {
                            clipData.getItemAt(i)?.uri?.let { uris.add(it) }
                        }
                    } else {
                        data.data?.let { uris.add(it) }
                    }

                    val assets = Arguments.createArray()
                    for ((idx, uri) in uris.withIndex()) {
                        val copied = copyAndCompressUri(uri, idx) ?: continue
                        val map = Arguments.createMap()
                        map.putString("uri", Uri.fromFile(copied.first).toString())
                        map.putString("fileName", copied.first.name)
                        map.putString("type", copied.second)
                        map.putDouble("fileSize", copied.first.length().toDouble())
                        assets.pushMap(map)
                    }

                    val res = Arguments.createMap()
                    res.putBoolean("didCancel", false)
                    res.putArray("assets", assets)
                    promise.resolve(res)
                } catch (e: Exception) {
                    promise.reject("PICK_ERROR", e.message ?: "Failed to read selected photos", e)
                }
            }
        }

    init {
        reactContext.addActivityEventListener(activityEventListener)
    }

    override fun getName(): String = "PropiraMediaPicker"

    @ReactMethod
    fun pickImages(limit: Int, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Current activity is unavailable")
            return
        }

        pendingPromise = promise
        maxSelection = if (limit > 0) minOf(limit, 10) else 10

        try {
            val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                type = "image/*"
                addCategory(Intent.CATEGORY_OPENABLE)
                putExtra(Intent.EXTRA_ALLOW_MULTIPLE, maxSelection > 1)
                putExtra(
                    Intent.EXTRA_MIME_TYPES,
                    arrayOf("image/jpeg", "image/png", "image/webp")
                )
            }
            val chooser = Intent.createChooser(intent, "Choose Property Photos")
            activity.startActivityForResult(chooser, REQ_PICK_IMAGES)
        } catch (e: Exception) {
            pendingPromise = null
            promise.reject("INTENT_ERROR", e.message ?: "Could not open photo gallery", e)
        }
    }

    @ReactMethod
    fun pickDocument(promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Current activity is unavailable")
            return
        }
        pendingPromise = promise
        try {
            val intent = Intent(Intent.ACTION_GET_CONTENT).apply {
                type = "*/*"
                addCategory(Intent.CATEGORY_OPENABLE)
                putExtra(
                    Intent.EXTRA_MIME_TYPES,
                    arrayOf("application/pdf", "image/jpeg", "image/png", "image/webp")
                )
            }
            val chooser = Intent.createChooser(intent, "Choose PDF or Image")
            activity.startActivityForResult(chooser, REQ_PICK_DOCUMENT)
        } catch (e: Exception) {
            pendingPromise = null
            promise.reject("INTENT_ERROR", e.message ?: "Could not open file picker", e)
        }
    }

    private fun copyDocumentUri(uri: Uri): Pair<File, String>? {
        val resolver = reactContext.contentResolver
        val rawMime = (resolver.getType(uri) ?: "application/pdf").lowercase()
        val origName = resolveDisplayName(uri, 0)
        val ext = when {
            rawMime.contains("pdf") || origName.lowercase().endsWith(".pdf") -> "pdf"
            rawMime.contains("png") -> "png"
            rawMime.contains("webp") -> "webp"
            else -> "jpg"
        }
        val finalMime = when (ext) {
            "pdf" -> "application/pdf"
            "png" -> "image/png"
            "webp" -> "image/webp"
            else -> "image/jpeg"
        }
        val outFile = File(
            reactContext.cacheDir,
            "propira_doc_${System.currentTimeMillis()}.$ext"
        )
        resolver.openInputStream(uri)?.use { input ->
            FileOutputStream(outFile).use { output ->
                input.copyTo(output)
            }
        } ?: return null
        return Pair(outFile, finalMime)
    }

    private fun resolveDisplayName(uri: Uri, idx: Int): String {
        try {
            reactContext.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val idxCol = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idxCol >= 0 && cursor.moveToFirst()) {
                    val name = cursor.getString(idxCol)
                    if (!name.isNullOrBlank()) return name
                }
            }
        } catch (_: Exception) {
        }
        return "property_${System.currentTimeMillis()}_$idx.jpg"
    }

    private fun copyAndCompressUri(uri: Uri, idx: Int): Pair<File, String>? {
        val resolver = reactContext.contentResolver
        val rawMime = (resolver.getType(uri) ?: "image/jpeg").lowercase()
        val origName = resolveDisplayName(uri, idx)
        val ext = when {
            rawMime.contains("png") -> "png"
            rawMime.contains("webp") -> "webp"
            else -> "jpg"
        }
        val outFile = File(
            reactContext.cacheDir,
            "propira_${System.currentTimeMillis()}_${idx}.$ext"
        )

        resolver.openInputStream(uri)?.use { input ->
            FileOutputStream(outFile).use { output ->
                input.copyTo(output)
            }
        } ?: return null

        // If already under 1.85MB and allowed format, keep original quality
        if (outFile.length() <= MAX_BYTES && (ext == "jpg" || ext == "png" || ext == "webp")) {
            val finalMime = when (ext) {
                "png" -> "image/png"
                "webp" -> "image/webp"
                else -> "image/jpeg"
            }
            return Pair(outFile, finalMime)
        }

        // Otherwise downscale & compress to JPEG safely under 2MB
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(outFile.absolutePath, bounds)
        var sample = 1
        while (bounds.outWidth / sample > MAX_DIM || bounds.outHeight / sample > MAX_DIM) {
            sample *= 2
        }
        val decodeOpts = BitmapFactory.Options().apply { inSampleSize = sample }
        val bmp = BitmapFactory.decodeFile(outFile.absolutePath, decodeOpts)
            ?: return Pair(outFile, "image/jpeg")

        val jpgFile = File(
            reactContext.cacheDir,
            "propira_${System.currentTimeMillis()}_${idx}_${origName.hashCode()}.jpg"
        )
        var quality = 85
        do {
            FileOutputStream(jpgFile).use { fos ->
                bmp.compress(Bitmap.CompressFormat.JPEG, quality, fos)
            }
            quality -= 10
        } while (jpgFile.length() > MAX_BYTES && quality >= 45)
        bmp.recycle()
        outFile.delete()

        return Pair(jpgFile, "image/jpeg")
    }
}

