package de.stallultra.futterrechner;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.net.Uri;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.text.method.DigitsKeyListener;
import android.util.TypedValue;
import android.view.KeyEvent;
import android.view.Window;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.util.Base64;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.OutputStream;

/**
 * Futterrechner als App: eine Hülle um die Webseite.
 * - Lädt die Seite von GitHub Pages (START_URL) → Updates kommen automatisch mit der Webseite.
 * - Eigener Speicher (getrennt vom Browser): die Gerätefreigabe bleibt erhalten, auch wenn der Browserverlauf gelöscht wird.
 * - Öffnet Einladungen (QR-Code / „In der App öffnen“) direkt.
 * - „Backup erstellen“ / „Backup laden“ funktionieren über die Android-Dateiauswahl.
 */
public class MainActivity extends Activity {

    private static final int DATEI_WAEHLEN = 1;
    private static final int DATEI_SPEICHERN = 2;
    private static final int MELDUNGEN_ERLAUBEN = 3;

    private WebView webView;
    private String startHost;
    private ValueCallback<Uri[]> dateiRueckgabe;
    private byte[] zuSpeichern;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Nur Debug-Versionen: Fernsteuerung für automatische Tests erlauben
        if (BuildConfig.DEBUG) WebView.setWebContentsDebuggingEnabled(true);
        webView = new WebView(this);
        // Ab Android 15 zeichnen Apps bis unter Statusleiste (oben) und Bedienleiste (unten). Damit nichts verdeckt wird
        // (z. B. „Betrieb & Geräte“ oben, Teilen-Knöpfe unten), bekommt die Seite genau so viel Abstand wie diese Leisten.
        FrameLayout rahmen = new FrameLayout(this);
        rahmen.setBackgroundColor(Color.parseColor("#2f3b45"));   // Farbe der Kopfzeile hinter den Leisten
        rahmen.addView(webView, new FrameLayout.LayoutParams(
            FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        rahmen.setOnApplyWindowInsetsListener((v, insets) -> {
            int links, oben, rechts, unten;
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets i = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                links = i.left; oben = i.top; rechts = i.right; unten = i.bottom;
            } else {
                links = insets.getSystemWindowInsetLeft(); oben = insets.getSystemWindowInsetTop();
                rechts = insets.getSystemWindowInsetRight(); unten = insets.getSystemWindowInsetBottom();
            }
            v.setPadding(links, oben, rechts, unten);
            return insets;
        });
        setContentView(rahmen);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        // Erkennungszeichen für die Webseite (dann zeigt sie z. B. keinen „In der App öffnen“-Knopf)
        s.setUserAgentString(s.getUserAgentString() + " FutterrechnerApp/" + BuildConfig.VERSION_NAME);
        // Ohne Netz (Stall): Seite aus dem Zwischenspeicher laden
        s.setCacheMode(hatNetz() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
        CookieManager.getInstance().setAcceptCookie(true);

        webView.addJavascriptInterface(new Bruecke(), "FutterrechnerApp");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return externOeffnen(request.getUrl());
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                view.getSettings().setCacheMode(hatNetz() ? WebSettings.LOAD_DEFAULT : WebSettings.LOAD_CACHE_ELSE_NETWORK);
                // „Backup erstellen“ lädt eine Datei über einen blob-Link herunter. Das kann die WebView nicht selbst –
                // deshalb wird die Datei an die App übergeben und dort über die Android-Dateiauswahl gespeichert.
                view.evaluateJavascript(
                    "(function(){if(window.__appDownload)return;window.__appDownload=true;" +
                    "var orig=HTMLAnchorElement.prototype.click;" +
                    "HTMLAnchorElement.prototype.click=function(){" +
                    " if(this.download&&this.href&&this.href.indexOf('blob:')===0){var n=this.download;" +
                    "  fetch(this.href).then(function(r){return r.blob()}).then(function(b){var f=new FileReader();" +
                    "   f.onload=function(){FutterrechnerApp.speichern(n,String(f.result).split(',')[1]||'',b.type||'application/json')};" +
                    "   f.readAsDataURL(b)});return;}" +
                    " return orig.apply(this,arguments)};})();", null);
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                // „Backup laden“
                if (dateiRueckgabe != null) dateiRueckgabe.onReceiveValue(null);
                dateiRueckgabe = callback;
                Intent i = new Intent(Intent.ACTION_GET_CONTENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                try {
                    startActivityForResult(Intent.createChooser(i, "Backup-Datei wählen"), DATEI_WAEHLEN);
                } catch (ActivityNotFoundException e) {
                    dateiRueckgabe = null;
                    return false;
                }
                return true;
            }

            // Meldungen der Webseite (alert/confirm/prompt) als app-typische Dialoge statt
            // Browser-Fenster mit „Die Seite unter https://… sagt:“.
            @Override
            public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
                return meldungZeigen(message, result, false);
            }

            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                return meldungZeigen(message, result, true);
            }

            @Override
            public boolean onJsPrompt(WebView view, String url, String message, String defaultValue, JsPromptResult result) {
                return eingabeZeigen(message, defaultValue, result);
            }
        });

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(zielAdresse(getIntent()));
        }
    }

    /** Dialog-Aussehen passend zur App (hell, Material). */
    private AlertDialog.Builder dialogBauen() {
        return new AlertDialog.Builder(this, android.R.style.Theme_Material_Light_Dialog_Alert);
    }

    /** Lesbarer Nachrichtentext (etwas größer, Zeilenumbrüche aus der Webseite bleiben erhalten). */
    private TextView nachrichtText(String message) {
        TextView t = new TextView(this);
        t.setText(message == null ? "" : message);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        t.setTextColor(Color.parseColor("#212121"));
        t.setLineSpacing(0, 1.15f);
        t.setTextIsSelectable(false);
        return t;
    }

    private int dp(int wert) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, wert, getResources().getDisplayMetrics()));
    }

    /** alert (nur OK) bzw. confirm (OK / Abbrechen). Ruft result genau einmal auf. */
    private boolean meldungZeigen(String message, JsResult result, boolean mitAbbrechen) {
        if (isFinishing() || (Build.VERSION.SDK_INT >= 17 && isDestroyed())) {
            result.cancel();
            return true;
        }
        final boolean[] erledigt = {false};
        ScrollView rolle = new ScrollView(this);
        TextView text = nachrichtText(message);
        text.setPadding(dp(24), dp(20), dp(24), dp(8));
        rolle.addView(text);
        AlertDialog.Builder b = dialogBauen()
            .setView(rolle)
            .setPositiveButton("OK", (d, w) -> {
                if (!erledigt[0]) { erledigt[0] = true; result.confirm(); }
            })
            .setOnCancelListener(d -> {
                // Zurück-Taste / außerhalb tippen
                if (!erledigt[0]) { erledigt[0] = true; if (mitAbbrechen) result.cancel(); else result.confirm(); }
            })
            .setOnDismissListener(d -> {
                if (!erledigt[0]) { erledigt[0] = true; result.cancel(); }
            });
        if (mitAbbrechen) {
            b.setNegativeButton("Abbrechen", (d, w) -> {
                if (!erledigt[0]) { erledigt[0] = true; result.cancel(); }
            });
        }
        try {
            b.show();
        } catch (Exception e) {
            if (!erledigt[0]) { erledigt[0] = true; result.cancel(); }
        }
        return true;
    }

    /** prompt: Text + Eingabefeld mit Vorgabewert (alles markiert, Tastatur geht auf). */
    private boolean eingabeZeigen(String message, String defaultValue, JsPromptResult result) {
        if (isFinishing() || (Build.VERSION.SDK_INT >= 17 && isDestroyed())) {
            result.cancel();
            return true;
        }
        final boolean[] erledigt = {false};
        String vorgabe = defaultValue == null ? "" : defaultValue;

        LinearLayout inhalt = new LinearLayout(this);
        inhalt.setOrientation(LinearLayout.VERTICAL);
        inhalt.setPadding(dp(24), dp(20), dp(24), dp(4));
        if (message != null && !message.isEmpty()) {
            TextView text = nachrichtText(message);
            text.setPadding(0, 0, 0, dp(8));
            inhalt.addView(text);
        }
        EditText feld = new EditText(this);
        feld.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        feld.setSingleLine(true);
        // Zahl als Vorgabe (z. B. „12,5“ oder „-3“) → Zahlentastatur mit Komma; sonst normale Texttastatur
        if (vorgabe.trim().matches("-?\\d+([.,]\\d+)?")) {
            feld.setInputType(InputType.TYPE_CLASS_NUMBER | InputType.TYPE_NUMBER_FLAG_DECIMAL | InputType.TYPE_NUMBER_FLAG_SIGNED);
            feld.setKeyListener(DigitsKeyListener.getInstance("0123456789,.-"));
        } else {
            feld.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        }
        feld.setImeOptions(EditorInfo.IME_ACTION_DONE);
        feld.setText(vorgabe);
        feld.setSelectAllOnFocus(true);
        feld.selectAll();
        inhalt.addView(feld, new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
        ScrollView rolle = new ScrollView(this);
        rolle.addView(inhalt);

        AlertDialog dialog = dialogBauen()
            .setView(rolle)
            .setPositiveButton("OK", (d, w) -> {
                if (!erledigt[0]) { erledigt[0] = true; result.confirm(feld.getText().toString()); }
            })
            .setNegativeButton("Abbrechen", (d, w) -> {
                if (!erledigt[0]) { erledigt[0] = true; result.cancel(); }
            })
            .setOnCancelListener(d -> {
                if (!erledigt[0]) { erledigt[0] = true; result.cancel(); }
            })
            .setOnDismissListener(d -> {
                if (!erledigt[0]) { erledigt[0] = true; result.cancel(); }
            })
            .create();
        // „Fertig“ auf der Tastatur = OK
        feld.setOnEditorActionListener((v, aktion, ereignis) -> {
            if (aktion == EditorInfo.IME_ACTION_DONE
                || (ereignis != null && ereignis.getKeyCode() == KeyEvent.KEYCODE_ENTER && ereignis.getAction() == KeyEvent.ACTION_DOWN)) {
                if (!erledigt[0]) { erledigt[0] = true; result.confirm(feld.getText().toString()); }
                dialog.dismiss();
                return true;
            }
            return false;
        });
        Window fenster = dialog.getWindow();
        if (fenster != null) fenster.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        dialog.setOnShowListener(d -> {
            feld.requestFocus();
            feld.selectAll();
            feld.postDelayed(() -> {
                InputMethodManager imm = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
                if (imm != null) imm.showSoftInput(feld, InputMethodManager.SHOW_IMPLICIT);
            }, 100);
        });
        try {
            dialog.show();
        } catch (Exception e) {
            if (!erledigt[0]) { erledigt[0] = true; result.cancel(); }
        }
        return true;
    }

    /** Welche Seite laden? Normal die Startseite, bei einer Einladung die Startseite mit ?einladung=… */
    private String zielAdresse(Intent intent) {
        String start = BuildConfig.START_URL;
        // Nur in Debug-Versionen (nie in der verschickten APK): andere Startseite zum Testen, z. B. lokaler Emulator
        if (BuildConfig.DEBUG && intent != null && intent.getStringExtra("testUrl") != null) {
            start = intent.getStringExtra("testUrl");
            startHost = Uri.parse(start).getHost();
        }
        Uri daten = intent != null ? intent.getData() : null;
        if (daten == null) return start;
        String code = null;
        if ("futterrechner".equals(daten.getScheme())) {
            code = daten.getQueryParameter("code");
        } else if ("https".equals(daten.getScheme())) {
            code = daten.getQueryParameter("einladung");
        }
        if (code != null && code.matches("[A-Za-z0-9]{8,64}")) {
            return start + (start.contains("?") ? "&" : "?") + "einladung=" + code;
        }
        return start;
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent.getData() != null) webView.loadUrl(zielAdresse(intent));
    }

    /** Links zu anderen Seiten (E-Mail, fremde Webseiten) im passenden Programm öffnen, die eigene Seite in der App. */
    private boolean externOeffnen(Uri uri) {
        String host = startHost != null ? startHost : Uri.parse(BuildConfig.START_URL).getHost();
        String schema = uri.getScheme();
        if (("https".equals(schema) || "http".equals(schema)) && host.equals(uri.getHost())) {
            return false; // eigene Seite: in der App bleiben
        }
        try {
            Intent i;
            if ("intent".equals(schema)) {
                i = Intent.parseUri(uri.toString(), Intent.URI_INTENT_SCHEME);
                i.addCategory(Intent.CATEGORY_BROWSABLE);
                i.setComponent(null);
                i.setSelector(null);
            } else {
                i = new Intent(Intent.ACTION_VIEW, uri);
            }
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, "Kann nicht geöffnet werden", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private boolean hatNetz() {
        ConnectivityManager cm = (ConnectivityManager) getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return true;
        NetworkCapabilities nc = cm.getNetworkCapabilities(cm.getActiveNetwork());
        return nc != null && nc.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
    }

    /** Wird aus der Webseite aufgerufen (window.FutterrechnerApp). */
    private class Bruecke {
        /** Text über das Android-Teilen-Menü verschicken (WhatsApp, SMS, E-Mail …). */
        @JavascriptInterface
        public void teilen(String text) {
            runOnUiThread(() -> {
                Intent i = new Intent(Intent.ACTION_SEND);
                i.setType("text/plain");
                i.putExtra(Intent.EXTRA_TEXT, text == null ? "" : text);
                startActivity(Intent.createChooser(i, "Teilen über"));
            });
        }

        /** Timer-Alarm: Wecker auf die Endzeit stellen (Millisekunden seit 1970). Fragt beim ersten Mal nach Benachrichtigungen. */
        @JavascriptInterface
        public void alarmStellen(double ende) {
            runOnUiThread(() -> {
                if (Build.VERSION.SDK_INT >= 33
                    && checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    requestPermissions(new String[]{android.Manifest.permission.POST_NOTIFICATIONS}, MELDUNGEN_ERLAUBEN);
                }
                TimerAlarm.stellen(MainActivity.this, (long) ende);
            });
        }

        /** Timer-Alarm abbestellen bzw. klingelnde Meldung beenden. */
        @JavascriptInterface
        public void alarmLoeschen() {
            runOnUiThread(() -> TimerAlarm.loeschen(MainActivity.this));
        }

        @JavascriptInterface
        public void speichern(String dateiname, String base64, String typ) {
            runOnUiThread(() -> {
                try {
                    zuSpeichern = Base64.decode(base64, Base64.DEFAULT);
                } catch (IllegalArgumentException e) {
                    Toast.makeText(MainActivity.this, "Datei fehlerhaft", Toast.LENGTH_SHORT).show();
                    return;
                }
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                i.addCategory(Intent.CATEGORY_OPENABLE);
                i.setType(typ == null || typ.isEmpty() ? "application/json" : typ);
                i.putExtra(Intent.EXTRA_TITLE, dateiname == null || dateiname.isEmpty() ? "futterrechner-backup.json" : dateiname);
                startActivityForResult(i, DATEI_SPEICHERN);
            });
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == DATEI_WAEHLEN) {
            Uri[] ergebnis = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) ergebnis = new Uri[]{data.getData()};
            if (dateiRueckgabe != null) dateiRueckgabe.onReceiveValue(ergebnis);
            dateiRueckgabe = null;
        } else if (requestCode == DATEI_SPEICHERN) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null && zuSpeichern != null) {
                try (OutputStream out = getContentResolver().openOutputStream(data.getData())) {
                    out.write(zuSpeichern);
                    Toast.makeText(this, "Backup gespeichert", Toast.LENGTH_SHORT).show();
                } catch (Exception e) {
                    Toast.makeText(this, "Speichern fehlgeschlagen", Toast.LENGTH_LONG).show();
                }
            }
            zuSpeichern = null;
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        webView.saveState(outState);
    }

    @Override
    public void onBackPressed() {
        // Zurück-Taste (Wunsch Fritz 13.12.2026): erst fragt die Seite (zurueckTaste() in index.html: Fenster schließen,
        // zum Rechner springen, nach oben scrollen). Nur wenn sie nichts mehr zu tun hat: Seite zurück bzw. App in den Hintergrund
        // (nicht beenden – dann startet sie beim nächsten Öffnen nicht neu).
        webView.evaluateJavascript("(function(){try{return typeof zurueckTaste==='function'&&zurueckTaste()===true;}catch(e){return false;}})()", wert -> {
            if ("true".equals(wert)) return;
            if (webView.canGoBack()) webView.goBack();
            else moveTaskToBack(true);
        });
    }

    @Override
    protected void onPause() {
        super.onPause();
        // Firestore schreibt beim Verstecken der Seite (visibilitychange) noch offene Änderungen
        CookieManager.getInstance().flush();
    }
}
