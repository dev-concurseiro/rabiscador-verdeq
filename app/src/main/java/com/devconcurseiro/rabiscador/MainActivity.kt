package com.devconcurseiro.rabiscador

import android.annotation.SuppressLint
import android.os.Bundle
import android.webkit.JavascriptInterface
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.appcompat.app.AppCompatActivity
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    private val JS_URL =
        "https://raw.githubusercontent.com/dev-concurseiro/rabiscador-verdeq/refs/heads/main/content.js"
    private val CSS_URL =
        "https://raw.githubusercontent.com/dev-concurseiro/rabiscador-verdeq/refs/heads/main/styles.css"

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
        }

        // Mantém compatibilidade com window.RabAndroid.botao() do seu content.js
        webView.addJavascriptInterface(object {
            @JavascriptInterface
            fun botao(): Boolean = false
        }, "RabAndroid")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val path = request?.url?.path ?: return super.shouldInterceptRequest(view, request)
                if (path.startsWith("/__rab/som/")) {
                    val fileName = path.removePrefix("/__rab/som/")
                    return try {
                        val stream = assets.open("som/$fileName")
                        WebResourceResponse("audio/mpeg", null, stream)
                    } catch (e: Exception) {
                        null
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (url != null && url.contains("verdeq.com.br")) {
                    injetarDoGitHub(view)
                }
            }
        }

        webView.loadUrl("https://app.verdeq.com.br/")
    }

    private fun injetarDoGitHub(view: WebView?) {
        val ts = System.currentTimeMillis()
        thread {
            val css = baixarTexto("$CSS_URL?t=$ts")
            val js = baixarTexto("$JS_URL?t=$ts")

            runOnUiThread {
                if (css.isNotBlank()) {
                    val cssEscapado = css
                        .replace("\\", "\\\\")
                        .replace("`", "\\`")
                        .replace("$", "\\$")
                    view?.evaluateJavascript(
                        """
                        (function(){
                          window.__rabAplicarCss = function() {
                            if (document.getElementById('rab-style-remoto')) return;
                            var s = document.createElement('style');
                            s.id = 'rab-style-remoto';
                            s.textContent = `$cssEscapado`;
                            document.head.appendChild(s);
                          };
                          window.__rabAplicarCss();
                        })();
                        """.trimIndent(),
                        null
                    )
                }

                if (js.isNotBlank()) {
                    view?.evaluateJavascript(js, null)
                }
            }
        }
    }

    private fun baixarTexto(urlStr: String): String {
        return try {
            val conn = URL(urlStr).openConnection() as HttpURLConnection
            conn.connectTimeout = 5000
            conn.readTimeout = 5000
            conn.useCaches = false
conn.setRequestProperty("Cache-Control", "no-cache, no-store, must-revalidate")
conn.setRequestProperty("Pragma", "no-cache")
            conn.inputStream.bufferedReader().use { it.readText() }
        } catch (e: Exception) {
            ""
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) webView.goBack() else super.onBackPressed()
    }
}
