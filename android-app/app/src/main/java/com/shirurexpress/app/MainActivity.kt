package com.shirurexpress.app

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.MediaStore
import android.view.HapticFeedbackConstants
import android.view.View
import android.webkit.*
import android.widget.ProgressBar
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import androidx.swiperefreshlayout.widget.SwipeRefreshLayout
import android.Manifest
import android.app.NotificationManager
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.io.File
import com.google.android.play.core.review.ReviewManagerFactory
import com.razorpay.Checkout
import com.razorpay.PaymentData
import com.razorpay.PaymentResultWithDataListener
import org.json.JSONObject
import androidx.activity.enableEdgeToEdge
import com.facebook.FacebookSdk
import com.facebook.appevents.AppEventsConstants
import com.facebook.appevents.AppEventsLogger
import com.shirurexpress.app.BuildConfig

class MainActivity : AppCompatActivity(), PaymentResultWithDataListener {

    private lateinit var webView: WebView
    private lateinit var progressBar: ProgressBar
    private lateinit var swipeRefresh: SwipeRefreshLayout
    private lateinit var errorView: View
    
    
    // Facebook SDK App Events Logger
    private lateinit var fbLogger: AppEventsLogger

    // Bluetooth thermal printer for delivery bills
    private val printerManager by lazy { PrinterManager(this) }
    // Runs once the Bluetooth permission dialog is answered (true = granted)
    private var pendingBluetoothAction: ((Boolean) -> Unit)? = null

    // The website's own files, served from inside the APK (see WebAppBundle.kt)
    private val webBundle by lazy { WebAppBundle(this) }
    private lateinit var splash: SplashOverlay
    private lateinit var bottomNav: BottomNavBar
    private val handler = Handler(Looper.getMainLooper())

    // True once the current page has drawn its first screen
    private var pageReady = false
    private var keyboardVisible = false
    private var lastUpdateCheckAt = 0L
    private var pausedAt = 0L
    // A newer web version was downloaded and is waiting for the next page load
    private var newVersionWaiting = false

    // Asks the page whether React has replaced the loading animation yet. Works
    // with every version of the website; newer ones also call appReady() sooner.
    private val readinessPoll = object : Runnable {
        override fun run() {
            if (pageReady || isDestroyed) return
            webView.evaluateJavascript(
                "(function(){var r=document.getElementById('root');" +
                    "return !!(r&&r.firstElementChild&&!r.querySelector('dotlottie-player'))})()"
            ) { result ->
                if (result == "true") onPageReady() else handler.postDelayed(this, READY_POLL_MS)
            }
        }
    }

    // The page never came up. A newer saved page falls back to the copy inside
    // the app (no network needed); only with working internet do we load
    // straight from the server, as older versions of the app did.
    private val startupWatchdog: Runnable = object : Runnable { override fun run() {
        if (pageReady || isDestroyed || webBundle.networkOnly) return
        if (webBundle.isUsingSavedShell) {
            // A newer web version needs files from the server; on a weak signal
            // they may not arrive. The version inside the app needs no network.
            Log.w("WebAppBundle", "Newer page did not start in time; using the bundled one")
            webBundle.discardSavedShell()
            webView.reload()
            return
        }
        if (!hasInternet()) {
            // Loading from the server cannot help without internet: keep waiting.
            handler.postDelayed(this, STARTUP_TIMEOUT_MS)
            return
        }
        Log.w("WebAppBundle", "Page did not start in time; loading from the server instead")
        webBundle.networkOnly = true
        webBundle.discardSavedShell()
        webView.reload()
    } }

    private fun hasInternet(): Boolean {
        val cm = getSystemService(android.net.ConnectivityManager::class.java) ?: return true
        val caps = cm.getNetworkCapabilities(cm.activeNetwork) ?: return false
        return caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }

    // File upload callback for WebView file chooser
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var geolocationCallback: GeolocationPermissions.Callback? = null
    private var geolocationOrigin: String? = null
    // G-Mart voice shopkeeper: a page microphone request waiting for the Android permission answer.
    private var pendingMicRequest: PermissionRequest? = null
    // URI for camera-captured photo
    private var cameraPhotoUri: Uri? = null

    // Provider permission request launcher (notifications)
    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        // Graceful handling without intrusive repeated popup dialogs
        val granted = permissions[Manifest.permission.POST_NOTIFICATIONS] == true
        Log.d("Permissions", "Notification permission granted: $granted")
    }

    // File chooser launcher for handling file upload in WebView
    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == RESULT_OK) {
            val data = result.data
            val resultUris: Array<Uri>? = when {
                data?.clipData != null -> {
                    val clipData = data.clipData!!
                    Array(clipData.itemCount) { i -> clipData.getItemAt(i).uri }
                }
                data?.data != null -> {
                    arrayOf(data.data!!)
                }
                cameraPhotoUri != null -> {
                    arrayOf(cameraPhotoUri!!)
                }
                else -> null
            }
            filePathCallback?.onReceiveValue(resultUris ?: arrayOf())
        } else {
            filePathCallback?.onReceiveValue(null)
        }
        filePathCallback = null
        cameraPhotoUri = null
    }

    companion object {
        private const val WEBSITE_URL = "https://shirur-express.onrender.com"
        private const val APP_USER_AGENT = "ShirurExpressApp/1.0 (Android; WebView)"
        private const val READY_POLL_MS = 300L
        // The splash never stays longer than this, even on a very slow connection
        private const val SPLASH_MAX_MS = 8000L
        private const val STARTUP_TIMEOUT_MS = 15000L
        private const val UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000L
        // Back in the app after this long, a waiting new version is loaded straight away
        private const val RELOAD_AFTER_BACKGROUND_MS = 30 * 60 * 1000L
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        MyFirebaseMessagingService.createAnnouncementsChannel(this)
        enableEdgeToEdge()
        setContentView(R.layout.activity_main)

        webView = findViewById(R.id.webView)
        progressBar = findViewById(R.id.progressBar)
        swipeRefresh = findViewById(R.id.swipeRefresh)
        errorView = findViewById(R.id.errorView)

        splash = SplashOverlay(findViewById(R.id.splashRoot))
        bottomNav = BottomNavBar(
            findViewById(R.id.bottomNav),
            findViewById(R.id.bottomNavIsland),
            findViewById(R.id.bottomNavIndicator),
            findViewById(R.id.bottomNavRow),
        ) { href ->
            webView.evaluateJavascript(
                "window.__nativeNavigate&&window.__nativeNavigate(${JSONObject.quote(href)});",
                null
            )
        }

        if (savedInstanceState == null) {
            // Fresh start: the splash animates on top while the app loads underneath.
            splash.show()
            handler.postDelayed({ dismissSplash() }, SPLASH_MAX_MS)
        } else {
            dismissSplash()
        }

        setupWebView()
        watchKeyboard()

        swipeRefresh.setColorSchemeResources(R.color.purple_500)
        swipeRefresh.setOnRefreshListener {
            swipeRefresh.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY)
            webView.reload()
        }

        // Warm up native Razorpay Checkout so it opens quickly when the customer pays
        try {
            Checkout.preload(applicationContext)
        } catch (e: Exception) {
            Log.e("RazorpayInit", "Failed to preload Razorpay Checkout", e)
        }

        try {
            FacebookSdk.sdkInitialize(applicationContext)
            AppEventsLogger.activateApp(application)
            fbLogger = AppEventsLogger.newLogger(this)
        } catch (e: Exception) {
            Log.e("FacebookSDK", "Failed to initialize Facebook SDK", e)
        }

        setupBackPressHandler()

        if (savedInstanceState == null) {
            loadUrl(WEBSITE_URL)
        }

        handleIntent(intent)

        // Once the first screen is up, quietly check whether the server has a newer version.
        handler.postDelayed({ checkForWebUpdate() }, 3000)
    }

    private fun dismissSplash() {
        if (splash.isShowing) {
            splash.dismiss {
                // The splash gradient behind the content is no longer needed.
                window.setBackgroundDrawableResource(R.color.background_dark)
            }
        } else if (findViewById<View>(R.id.splashRoot).visibility != View.VISIBLE) {
            window.setBackgroundDrawableResource(R.color.background_dark)
        }
    }

    /** The current page has drawn its first screen. */
    private fun onPageReady() {
        if (pageReady) return
        pageReady = true
        handler.removeCallbacks(readinessPoll)
        handler.removeCallbacks(startupWatchdog)
        dismissSplash()
    }

    private fun isAppPage(url: String?): Boolean =
        url != null && Uri.parse(url).host == WebAppBundle.HOST

    private fun updateBottomNavBlock() {
        // The bar steps aside for the keyboard and for the offline screen.
        bottomNav.blocked = keyboardVisible || errorView.visibility == View.VISIBLE
    }

    private fun watchKeyboard() {
        val root = findViewById<View>(R.id.contentRoot)
        root.viewTreeObserver.addOnGlobalLayoutListener {
            val visible = ViewCompat.getRootWindowInsets(root)
                ?.isVisible(WindowInsetsCompat.Type.ime()) == true
            if (visible != keyboardVisible) {
                keyboardVisible = visible
                updateBottomNavBlock()
            }
        }
    }

    /** Looks for a newer version of the website on the server, off the main thread. */
    private fun checkForWebUpdate(thenReload: Boolean = false) {
        if (!webBundle.isAvailable || webBundle.networkOnly) {
            if (thenReload) webView.reload()
            return
        }
        lastUpdateCheckAt = SystemClock.elapsedRealtime()
        Thread {
            val updated = webBundle.checkForUpdate()
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                if (thenReload) {
                    newVersionWaiting = false
                    webView.reload()
                } else if (updated) {
                    newVersionWaiting = true
                }
            }
        }.start()
    }

    private val locationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { permissions ->
        val granted = permissions[Manifest.permission.ACCESS_FINE_LOCATION] == true ||
            permissions[Manifest.permission.ACCESS_COARSE_LOCATION] == true
        geolocationCallback?.invoke(geolocationOrigin, granted, false)
        geolocationCallback = null
        geolocationOrigin = null
    }

    private val micPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val request = pendingMicRequest
        pendingMicRequest = null
        if (request == null) return@registerForActivityResult
        if (granted) request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else request.deny()
    }

    private val bluetoothPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val action = pendingBluetoothAction
        pendingBluetoothAction = null
        action?.invoke(granted)
    }

    private fun hasBluetoothPermission(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED

    /** Runs [action] with true once Bluetooth permission is available, asking for it if needed. */
    private fun withBluetoothPermission(action: (Boolean) -> Unit) {
        runOnUiThread {
            if (hasBluetoothPermission()) {
                action(true)
            } else {
                // A newer request replaces an unanswered one; tell the old caller it did not run.
                pendingBluetoothAction?.invoke(false)
                pendingBluetoothAction = action
                bluetoothPermissionLauncher.launch(Manifest.permission.BLUETOOTH_CONNECT)
            }
        }
    }

    private fun sendPrinterResultToWeb(requestId: String, result: JSONObject) {
        val safeId = JSONObject.quote(requestId)
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__onPrinterResult && window.__onPrinterResult($safeId, $result);",
                null
            )
        }
    }

    private fun printerError(code: String, message: String) =
        JSONObject().put("ok", false).put("code", code).put("message", message)

    private fun checkAllPermissions() {
        val permissionsToRequest = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                permissionsToRequest.add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        if (permissionsToRequest.isNotEmpty()) {
            permissionLauncher.launch(permissionsToRequest.toTypedArray())
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun setupWebView() {
        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            userAgentString = "$userAgentString $APP_USER_AGENT"
            builtInZoomControls = true
            displayZoomControls = false
            useWideViewPort = true
            loadWithOverviewMode = true
            cacheMode = WebSettings.LOAD_DEFAULT
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            setSupportMultipleWindows(false)
            javaScriptCanOpenWindowsAutomatically = false
            setGeolocationEnabled(true)
        }

        // Keep the login session cookie. Without an explicit flush, WebView only
        // writes cookies to disk occasionally, so if Android kills the app in the
        // background the session cookie is lost and the user appears logged out.
        CookieManager.getInstance().apply {
            setAcceptCookie(true)
            setAcceptThirdPartyCookies(webView, true)
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidApp")

        // Once the website's service worker is running, page requests go through
        // it instead of the WebViewClient below, so it gets the same local files.
        ServiceWorkerController.getInstance().setServiceWorkerClient(object : ServiceWorkerClient() {
            override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? =
                webBundle.intercept(request)
        })

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView?, request: WebResourceRequest?): WebResourceResponse? =
                request?.let { webBundle.intercept(it) }

            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                super.onPageStarted(view, url, favicon)
                // No loading bar under the splash, or for pages that open from the phone at once.
                val servedLocally = webBundle.isAvailable && !webBundle.networkOnly && isAppPage(url)
                progressBar.visibility = if (splash.isShowing || servedLocally) View.GONE else View.VISIBLE
                errorView.visibility = View.GONE
                updateBottomNavBlock()

                pageReady = false
                handler.removeCallbacks(readinessPoll)
                handler.removeCallbacks(startupWatchdog)
                if (servedLocally) handler.postDelayed(startupWatchdog, STARTUP_TIMEOUT_MS)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                progressBar.visibility = View.GONE
                swipeRefresh.isRefreshing = false
                injectCustomCSS()
                CookieManager.getInstance().flush()
                if (isAppPage(url)) {
                    if (!pageReady) handler.post(readinessPoll)
                } else {
                    // Not our website (e.g. a payment page): nothing to wait for.
                    dismissSplash()
                }
            }

            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) showErrorPage()
            }

            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val url = request?.url?.toString() ?: return false
                
                // 1. Direct UPI schemes (GPay tez, PhonePe, Paytm, BHIM, upi://)
                if (url.startsWith("upi:") || url.startsWith("intent:") || url.startsWith("paytmmp:") || url.startsWith("phonepe:") || url.startsWith("tez:")) {
                    try {
                        val intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME)
                        if (intent != null) {
                            intent.addCategory(Intent.CATEGORY_BROWSABLE)
                            intent.component = null
                            if (intent.resolveActivity(packageManager) != null) {
                                startActivity(intent)
                                return true
                            }
                            // Fallback URL if target UPI app is not installed
                            val fallbackUrl = intent.getStringExtra("browser_fallback_url")
                            if (!fallbackUrl.isNullOrEmpty()) {
                                view?.loadUrl(fallbackUrl)
                                return true
                            }
                        }
                    } catch (e: Exception) {
                        Log.e("UPIIntent", "Failed to launch UPI Intent: $url", e)
                    }
                    return true
                }

                // 3. Keep internal Shirur Express web pages inside WebView
                if (url.contains("shirur-express.onrender.com") || url.contains("api.razorpay.com")) {
                    return false
                }
                
                if (url.startsWith("tel:") || url.startsWith("mailto:") || url.startsWith("whatsapp:") || url.contains("whatsapp.com")) {
                    try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: Exception) { }
                    return true
                }
                
                if (url.startsWith("http://") || url.startsWith("https://")) {
                    try { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) } catch (e: Exception) { }
                    return true
                }
                return false
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onProgressChanged(view: WebView?, newProgress: Int) {
                progressBar.progress = newProgress
                if (newProgress == 100) progressBar.visibility = View.GONE
            }

            override fun onJsAlert(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                AlertDialog.Builder(this@MainActivity).setTitle("Shirur Express").setMessage(message)
                    .setPositiveButton("OK") { _, _ -> result?.confirm() }.setCancelable(false).show()
                return true
            }

            override fun onJsConfirm(view: WebView?, url: String?, message: String?, result: JsResult?): Boolean {
                AlertDialog.Builder(this@MainActivity).setTitle("Shirur Express").setMessage(message)
                    .setPositiveButton("OK") { _, _ -> result?.confirm() }
                    .setNegativeButton("Cancel") { _, _ -> result?.cancel() }.setCancelable(false).show()
                return true
            }

            override fun onGeolocationPermissionsShowPrompt(origin: String?, callback: GeolocationPermissions.Callback?) {
                val hasLocationPermission = ContextCompat.checkSelfPermission(
                    this@MainActivity,
                    Manifest.permission.ACCESS_FINE_LOCATION
                ) == PackageManager.PERMISSION_GRANTED
                if (hasLocationPermission) {
                    callback?.invoke(origin, true, false)
                } else {
                    // Ask only after a page feature actually requests location.
                    geolocationCallback = callback
                    geolocationOrigin = origin
                    locationPermissionLauncher.launch(arrayOf(
                        Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION,
                    ))
                }
            }

            // Microphone for the G-Mart voice shopkeeper: only our own site, only audio capture,
            // and the Android permission is asked only when a page actually requests the mic.
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                val ownOrigin = Uri.parse(WEBSITE_URL)
                val origin = request.origin
                val audioOnly = request.resources.isNotEmpty() &&
                    request.resources.all { it == PermissionRequest.RESOURCE_AUDIO_CAPTURE }
                if (origin?.scheme != "https" || origin.host != ownOrigin.host || !audioOnly) {
                    request.deny()
                    return
                }
                if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    request.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE))
                } else {
                    pendingMicRequest?.deny()
                    pendingMicRequest = request
                    micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
                }
            }

            override fun onPermissionRequestCanceled(request: PermissionRequest?) {
                if (request != null && request == pendingMicRequest) pendingMicRequest = null
            }

            override fun onShowFileChooser(webView: WebView?, filePathCallback: ValueCallback<Array<Uri>>?, fileChooserParams: FileChooserParams?): Boolean {
                this@MainActivity.filePathCallback?.onReceiveValue(null)
                this@MainActivity.filePathCallback = filePathCallback
                try {
                    val cameraIntents = mutableListOf<Intent>()
                    if (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                        val photoFile = File(File(cacheDir, "camera_photos").apply { mkdirs() }, "photo_${System.currentTimeMillis()}.jpg")
                        cameraPhotoUri = FileProvider.getUriForFile(this@MainActivity, "${packageName}.fileprovider", photoFile)
                        val captureIntent = Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply { putExtra(MediaStore.EXTRA_OUTPUT, cameraPhotoUri) }
                        val resolvedActivities = packageManager.queryIntentActivities(captureIntent, 0)
                        for (resolvedActivity in resolvedActivities) {
                            cameraIntents.add(Intent(captureIntent).apply { setPackage(resolvedActivity.activityInfo.packageName) })
                        }
                    }
                    val galleryIntent = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                        if (fileChooserParams?.mode == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE) putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true)
                    }
                    val chooserIntent = Intent.createChooser(galleryIntent, "Select Image")
                    if (cameraIntents.isNotEmpty()) chooserIntent.putExtra(Intent.EXTRA_INITIAL_INTENTS, cameraIntents.toTypedArray())
                    fileChooserLauncher.launch(chooserIntent)
                    return true
                } catch (e: Exception) {
                    this@MainActivity.filePathCallback?.onReceiveValue(null)
                    return false
                }
            }
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
    }

    private fun setupBackPressHandler() {
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (!pageReady || errorView.visibility == View.VISIBLE) {
                    goBackOrExit()
                    return
                }
                // Like any Android app: Back first closes an open popup, sheet or
                // menu. The website reports whether it had one to close.
                webView.evaluateJavascript(
                    "(function(){try{return !!(window.__nativeBack&&window.__nativeBack())}catch(e){return false}})()"
                ) { handled ->
                    if (handled != "true" && !isDestroyed) goBackOrExit()
                }
            }
        })
    }

    private fun goBackOrExit() {
        if (webView.canGoBack()) webView.goBack()
        else {
            AlertDialog.Builder(this@MainActivity).setTitle("Exit App").setMessage("Are you sure you want to exit?")
                .setPositiveButton("Yes") { _, _ -> finish() }.setNegativeButton("No", null).show()
        }
    }

    private fun loadUrl(url: String) {
        errorView.visibility = View.GONE
        webView.visibility = View.VISIBLE
        webView.loadUrl(url)
    }

    private fun showErrorPage() {
        webView.visibility = View.GONE
        errorView.visibility = View.VISIBLE
        progressBar.visibility = View.GONE
        swipeRefresh.isRefreshing = false
        handler.removeCallbacks(readinessPoll)
        handler.removeCallbacks(startupWatchdog)
        splash.hideNow()
        window.setBackgroundDrawableResource(R.color.background_dark)
        updateBottomNavBlock()
    }

    private fun injectCustomCSS() {
        val css = "body { -webkit-touch-callout: none; -webkit-user-select: none; } ::-webkit-scrollbar { display: none; }"
        val js = "javascript:(function() { var style = document.createElement('style'); style.type = 'text/css'; style.innerHTML = '$css'; document.head.appendChild(style); })()"
        webView.evaluateJavascript(js, null)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleIntent(intent)
    }

    private fun handleIntent(intent: Intent) {
        val data = intent.data
        if (data != null && data.host == "shirur-express.onrender.com") {
            loadUrl(data.toString())
            return
        }
        // Tapped notification: FCM puts its data fields in the extras. Only in-app paths are followed.
        val navigateTo = intent.getStringExtra("navigateTo")
        if (navigateTo != null && navigateTo.startsWith("/") && !navigateTo.startsWith("//")) {
            intent.removeExtra("navigateTo")
            loadUrl(WEBSITE_URL + navigateTo)
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onRestoreInstanceState(savedInstanceState: Bundle) {
        super.onRestoreInstanceState(savedInstanceState)
        webView.restoreState(savedInstanceState)
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()

        val now = SystemClock.elapsedRealtime()
        val awayFor = if (pausedAt == 0L) 0L else now - pausedAt
        if (newVersionWaiting && awayFor >= RELOAD_AFTER_BACKGROUND_MS && isAppPage(webView.url)) {
            // Coming back after a long break: start on the new version (the cart is saved).
            newVersionWaiting = false
            webView.reload()
        } else if (lastUpdateCheckAt != 0L && now - lastUpdateCheckAt >= UPDATE_CHECK_INTERVAL_MS) {
            checkForWebUpdate()
        }
    }

    override fun onPause() {
        super.onPause()
        pausedAt = SystemClock.elapsedRealtime()
        webView.onPause()
        CookieManager.getInstance().flush()
    }

    override fun onStop() {
        super.onStop()
        CookieManager.getInstance().flush()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        CookieManager.getInstance().flush()
        webView.destroy()
        super.onDestroy()
    }

    fun onRetryClick(view: View) {
        loadUrl(WEBSITE_URL)
    }

    inner class AndroidBridge {
        // ---- App shell (since 1.5.0) ----

        // The website calls this as soon as its first screen is drawn, so the splash can lift.
        @android.webkit.JavascriptInterface
        fun appReady() {
            runOnUiThread { if (!isDestroyed) onPageReady() }
        }

        // The website sends the bottom tabs, the selected one, colours and
        // whether the bar should show. Its presence also tells the website not
        // to draw its own bar.
        @android.webkit.JavascriptInterface
        fun setBottomNav(stateJson: String) {
            runOnUiThread { if (!isDestroyed) bottomNav.update(stateJson) }
        }

        // A short vibration for touches that change something: "tap", "success" or "warning".
        // Uses the phone's own touch-feedback setting, so it stays silent if the user turned that off.
        @android.webkit.JavascriptInterface
        fun haptic(kind: String) {
            val effect = when (kind) {
                "success" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM else HapticFeedbackConstants.VIRTUAL_KEY
                "warning" -> if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.REJECT else HapticFeedbackConstants.LONG_PRESS
                else -> HapticFeedbackConstants.VIRTUAL_KEY
            }
            runOnUiThread { if (!isDestroyed) webView.performHapticFeedback(effect) }
        }

        // The website found it is out of date (a file from its version is gone
        // from the server): fetch the newest version, then reload.
        @android.webkit.JavascriptInterface
        fun reloadFresh() {
            runOnUiThread { if (!isDestroyed) checkForWebUpdate(thenReload = true) }
        }

        // The website turns swipe-to-refresh off while the finger is inside a popup or another
        // inner scrolling list, where pulling down means "scroll up", not "reload".
        @android.webkit.JavascriptInterface
        fun setPullToRefreshEnabled(enabled: Boolean) {
            runOnUiThread {
                if (!swipeRefresh.isRefreshing) swipeRefresh.isEnabled = enabled
            }
        }

        // Opens native Razorpay Checkout (supports UPI apps). The website calls this
        // instead of checkout.js when running inside the app; the result comes back
        // through window.__onNativePaymentResult.
        @android.webkit.JavascriptInterface
        fun startRazorpayPayment(optionsJson: String) {
            runOnUiThread {
                try {
                    val options = JSONObject(optionsJson)
                    val checkout = Checkout()
                    checkout.setKeyID(options.getString("key"))
                    checkout.open(this@MainActivity, options)
                } catch (e: Exception) {
                    Log.e("RazorpayCheckout", "Failed to open native checkout", e)
                    sendPaymentResultToWeb(JSONObject().apply {
                        put("status", "error")
                        put("description", "Could not open payment. Please try again.")
                    })
                }
            }
        }

        // ---- Bluetooth thermal printer (delivery bills) ----
        // Async calls answer through window.__onPrinterResult(requestId, result).

        @android.webkit.JavascriptInterface
        fun isPrinterSupported(): Boolean = true

        // Since 1.4.0: receipts can carry a raster image (the logo).
        @android.webkit.JavascriptInterface
        fun printerSupportsImages(): Boolean = true

        @android.webkit.JavascriptInterface
        fun getSavedPrinter(): String = printerManager.savedPrinter()?.toString() ?: ""

        @android.webkit.JavascriptInterface
        fun savePrinter(address: String, name: String) = printerManager.savePrinter(address, name)

        @android.webkit.JavascriptInterface
        fun clearPrinter() = printerManager.clearPrinter()

        @android.webkit.JavascriptInterface
        fun listPairedPrinters(requestId: String) {
            withBluetoothPermission { granted ->
                if (!granted) {
                    sendPrinterResultToWeb(requestId, printerError("PERMISSION_DENIED", "Allow 'Nearby devices' permission to use the printer."))
                    return@withBluetoothPermission
                }
                val result = try {
                    JSONObject().put("ok", true).put("devices", printerManager.pairedDevices())
                } catch (e: PrinterManager.PrinterException) {
                    printerError(e.code, e.message ?: "Bluetooth error")
                } catch (e: Exception) {
                    Log.e("Printer", "Could not list paired devices", e)
                    printerError("LIST_FAILED", "Could not read paired Bluetooth devices.")
                }
                sendPrinterResultToWeb(requestId, result)
            }
        }

        @android.webkit.JavascriptInterface
        fun printReceipt(requestId: String, payloadJson: String) {
            withBluetoothPermission { granted ->
                if (!granted) {
                    sendPrinterResultToWeb(requestId, printerError("PERMISSION_DENIED", "Allow 'Nearby devices' permission to use the printer."))
                    return@withBluetoothPermission
                }
                printerManager.print(payloadJson) { result -> sendPrinterResultToWeb(requestId, result) }
            }
        }

        // Opens this app's own settings page, so a customer who said "Don't allow"
        // can turn location back on (Android stops showing the popup after that).
        @android.webkit.JavascriptInterface
        fun openAppSettings() {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName")))
                } catch (e: Exception) {
                    Log.e("Settings", "Could not open app settings", e)
                }
            }
        }

        @android.webkit.JavascriptInterface
        fun openBluetoothSettings() {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
                } catch (e: Exception) {
                    Log.e("Printer", "Could not open Bluetooth settings", e)
                }
            }
        }

        @android.webkit.JavascriptInterface
        fun getFcmToken(): String {
            val prefs = getSharedPreferences("app_prefs", Context.MODE_PRIVATE)
            return prefs.getString("fcm_token", "") ?: ""
        }

        @android.webkit.JavascriptInterface
        fun isNativeApp(): Boolean = true

        // The website asks this before sending live order-status updates (pinned notification).
        @android.webkit.JavascriptInterface
        fun supportsLiveOrderStatus(): Boolean = true

        // Share a dish / salon service: the website draws the picture card and passes it here as a
        // base64 PNG with the text and link. Opens Android's share sheet (WhatsApp, Instagram, ...).
        @android.webkit.JavascriptInterface
        fun shareImage(base64Png: String, text: String, fileName: String) {
            runOnUiThread {
                try {
                    val bytes = android.util.Base64.decode(base64Png, android.util.Base64.DEFAULT)
                    val dir = java.io.File(cacheDir, "shared_images").apply { mkdirs() }
                    val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "shirur-express.png" }
                    val file = java.io.File(dir, safeName)
                    file.writeBytes(bytes)
                    val uri = FileProvider.getUriForFile(this@MainActivity, "${packageName}.fileprovider", file)
                    val send = Intent(Intent.ACTION_SEND).apply {
                        type = "image/png"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        putExtra(Intent.EXTRA_TEXT, text)
                        clipData = android.content.ClipData.newRawUri("", uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                    startActivity(Intent.createChooser(send, "Share via"))
                } catch (e: Exception) {
                    android.util.Log.e("ShareImage", "Could not share image", e)
                    Toast.makeText(this@MainActivity, "Couldn't share right now", Toast.LENGTH_SHORT).show()
                }
            }
        }

        // The website compares this with the latest Play Store version to show the update popup.
        @android.webkit.JavascriptInterface
        fun getAppVersionCode(): Int = BuildConfig.VERSION_CODE

        // Google's own "Rate this app" sheet, shown over the app. Google decides
        // whether it actually appears (it limits how often a user sees it).
        @android.webkit.JavascriptInterface
        fun requestReview() {
            runOnUiThread {
                if (isDestroyed) return@runOnUiThread
                val manager = ReviewManagerFactory.create(this@MainActivity)
                manager.requestReviewFlow().addOnCompleteListener { task ->
                    if (task.isSuccessful && !isDestroyed) manager.launchReviewFlow(this@MainActivity, task.result)
                }
            }
        }

        // "Share Snap" (since 1.5.4): the website draws the snap and hands it over as base64 JPEG.
        // Opens Snapchat's send screen with the image; without Snapchat, the normal share sheet.
        @android.webkit.JavascriptInterface
        fun shareImageToSnapchat(base64Jpeg: String): Boolean {
            return try {
                val dir = File(cacheDir, "snaps").apply { mkdirs() }
                val file = File(dir, "shirur-express-snap.jpg")
                file.writeBytes(android.util.Base64.decode(base64Jpeg, android.util.Base64.DEFAULT))
                val uri = FileProvider.getUriForFile(this@MainActivity, "${BuildConfig.APPLICATION_ID}.fileprovider", file)
                val send = Intent(Intent.ACTION_SEND).apply {
                    type = "image/jpeg"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                runOnUiThread {
                    try {
                        startActivity(Intent(send).setPackage("com.snapchat.android"))
                    } catch (e: android.content.ActivityNotFoundException) {
                        startActivity(Intent.createChooser(send, "Share your snap"))
                    }
                }
                true
            } catch (e: Exception) {
                false
            }
        }

        // Combo offer story (since 1.5.4): the website hands over a 9:16 JPEG as base64.
        // Opens Instagram's story editor with it as the background; if Instagram can't take
        // a story share, Instagram's own share screen (Feed / Story / Chats). Returns false
        // when Instagram isn't installed, so the website shows the normal share sheet.
        @android.webkit.JavascriptInterface
        fun shareImageToInstagramStory(base64Jpeg: String, link: String): Boolean {
            return try {
                val dir = File(cacheDir, "shared_images").apply { mkdirs() }
                val file = File(dir, "shirur-express-story.jpg")
                file.writeBytes(android.util.Base64.decode(base64Jpeg, android.util.Base64.DEFAULT))
                val uri = FileProvider.getUriForFile(this@MainActivity, "${BuildConfig.APPLICATION_ID}.fileprovider", file)
                val instagram = "com.instagram.android"
                grantUriPermission(instagram, uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                val story = Intent("com.instagram.share.ADD_TO_STORY").apply {
                    setDataAndType(uri, "image/jpeg")
                    setPackage(instagram)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    putExtra("content_url", link)
                    val appId = getString(R.string.facebook_app_id)
                    if (appId.all { it.isDigit() }) putExtra("source_application", appId)
                }
                val feed = Intent(Intent.ACTION_SEND).apply {
                    type = "image/jpeg"
                    putExtra(Intent.EXTRA_STREAM, uri)
                    setPackage(instagram)
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                }
                val target = when {
                    story.resolveActivity(packageManager) != null -> story
                    feed.resolveActivity(packageManager) != null -> feed
                    else -> return false
                }
                runOnUiThread {
                    try { startActivity(target) } catch (e: Exception) {
                        Toast.makeText(this@MainActivity, "Couldn't open Instagram", Toast.LENGTH_SHORT).show()
                    }
                }
                true
            } catch (e: Exception) {
                false
            }
        }

        @android.webkit.JavascriptInterface
        fun showToast(message: String) {
            runOnUiThread { Toast.makeText(this@MainActivity, message, Toast.LENGTH_SHORT).show() }
        }

        @android.webkit.JavascriptInterface
        fun isNotificationPermissionGranted(): Boolean = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED else true

        @android.webkit.JavascriptInterface
        fun isFullScreenIntentGranted(): Boolean = if (Build.VERSION.SDK_INT >= 34) getSystemService(NotificationManager::class.java)?.canUseFullScreenIntent() ?: false else true

        @android.webkit.JavascriptInterface
        fun getPermissionStatus(): String {
            // Overlay and battery-optimization exemptions are intentionally not
            // requested. Firebase notifications remain the delivery mechanism.
            val status = mapOf("displayOverApps" to true, "batteryOptimization" to true, "notifications" to isNotificationPermissionGranted(), "fullScreenIntent" to isFullScreenIntentGranted())
            return org.json.JSONObject(status).toString()
        }

        // Customers' "Turn on notifications" popup: asks Android for the notification permission,
        // or opens this app's notification settings when Android won't ask again.
        @android.webkit.JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread {
                if (isNotificationPermissionGranted()) return@runOnUiThread
                val canAsk = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                    (ContextCompat.checkSelfPermission(this@MainActivity, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) &&
                    !getSharedPreferences("app_prefs", Context.MODE_PRIVATE).getBoolean("notif_asked", false)
                if (canAsk) {
                    getSharedPreferences("app_prefs", Context.MODE_PRIVATE).edit().putBoolean("notif_asked", true).apply()
                    permissionLauncher.launch(arrayOf(Manifest.permission.POST_NOTIFICATIONS))
                } else {
                    startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
                }
            }
        }

        @android.webkit.JavascriptInterface
        fun requestSystemPermissions() {
            runOnUiThread {
                checkAllPermissions()
                // This is only reached from the provider-facing permission banner,
                // never automatically during app launch.
                if (Build.VERSION.SDK_INT >= 34 && !isFullScreenIntentGranted()) {
                    startActivity(Intent(
                        Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                        Uri.fromParts("package", packageName, null)
                    ))
                }
            }
        }

        @android.webkit.JavascriptInterface
        fun areAllPermissionsGranted(): Boolean = isNotificationPermissionGranted() && isFullScreenIntentGranted()

        @android.webkit.JavascriptInterface
        fun logFacebookEvent(eventName: String, paramsJson: String) {
            try {
                if (!::fbLogger.isInitialized) return
                val json = JSONObject(paramsJson)
                val name = facebookEventNames[eventName] ?: eventName
                val params = facebookParams(json)
                val value = json.optDouble("value")
                if (value.isNaN()) fbLogger.logEvent(name, params) else fbLogger.logEvent(name, value, params)
            } catch (e: Exception) {
                Log.e("FacebookSDK", "Failed to log event $eventName", e)
            }
        }

        @android.webkit.JavascriptInterface
        fun logFacebookPurchase(amount: Double, currency: String, paramsJson: String) {
            try {
                if (!::fbLogger.isInitialized) return
                fbLogger.logPurchase(
                    java.math.BigDecimal.valueOf(amount),
                    java.util.Currency.getInstance(currency),
                    facebookParams(JSONObject(paramsJson))
                )
            } catch (e: Exception) {
                Log.e("FacebookSDK", "Failed to log purchase", e)
            }
        }

        // The website sends Meta Pixel names; the app SDK calls the same standard events and
        // parameters something else. Untranslated, Meta counts them as custom events.
        private val facebookEventNames = mapOf(
            "AddPaymentInfo" to AppEventsConstants.EVENT_NAME_ADDED_PAYMENT_INFO,
            "AddToCart" to AppEventsConstants.EVENT_NAME_ADDED_TO_CART,
            "AddToWishlist" to AppEventsConstants.EVENT_NAME_ADDED_TO_WISHLIST,
            "CompleteRegistration" to AppEventsConstants.EVENT_NAME_COMPLETED_REGISTRATION,
            "InitiateCheckout" to AppEventsConstants.EVENT_NAME_INITIATED_CHECKOUT,
            "Search" to AppEventsConstants.EVENT_NAME_SEARCHED,
            "ViewContent" to AppEventsConstants.EVENT_NAME_VIEWED_CONTENT
        )

        private val facebookParamNames = mapOf(
            "content_ids" to AppEventsConstants.EVENT_PARAM_CONTENT_ID,
            "content_type" to AppEventsConstants.EVENT_PARAM_CONTENT_TYPE,
            "contents" to AppEventsConstants.EVENT_PARAM_CONTENT,
            "currency" to AppEventsConstants.EVENT_PARAM_CURRENCY,
            "num_items" to AppEventsConstants.EVENT_PARAM_NUM_ITEMS,
            "search_string" to AppEventsConstants.EVENT_PARAM_SEARCH_STRING
        )

        /** Event parameters for the SDK. "value" is left out: it is passed as the event's own value. */
        private fun facebookParams(json: JSONObject): Bundle {
            val params = Bundle()
            for (key in json.keys()) {
                if (key == "value" || json.isNull(key)) continue
                val name = facebookParamNames[key] ?: key
                when (val value = json.get(key)) {
                    is Int -> params.putInt(name, value)
                    is Double -> params.putDouble(name, value)
                    else -> params.putString(name, value.toString())
                }
            }
            return params
        }
    }

    // --- Native Razorpay Checkout results, forwarded to the website ---
    override fun onPaymentSuccess(razorpayPaymentId: String?, paymentData: PaymentData?) {
        sendPaymentResultToWeb(JSONObject().apply {
            put("status", "success")
            put("razorpay_payment_id", paymentData?.paymentId ?: razorpayPaymentId ?: "")
            put("razorpay_order_id", paymentData?.orderId ?: "")
            put("razorpay_signature", paymentData?.signature ?: "")
        })
    }

    override fun onPaymentError(code: Int, response: String?, paymentData: PaymentData?) {
        var description = "Payment failed. Please try again."
        try {
            val error = JSONObject(response ?: "{}").optJSONObject("error")
            error?.optString("description")?.takeIf { it.isNotBlank() }?.let { description = it }
        } catch (e: Exception) { }
        sendPaymentResultToWeb(JSONObject().apply {
            put("status", if (code == Checkout.PAYMENT_CANCELED) "cancelled" else "error")
            put("code", code)
            put("description", description)
        })
    }

    private fun sendPaymentResultToWeb(result: JSONObject) {
        runOnUiThread {
            webView.evaluateJavascript(
                "window.__onNativePaymentResult && window.__onNativePaymentResult($result);",
                null
            )
        }
    }
}
