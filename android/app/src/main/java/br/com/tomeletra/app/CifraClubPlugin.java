package br.com.tomeletra.app;

import android.annotation.SuppressLint;
import android.app.Dialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Mostra a página real do Cifra Club por cima do app, como um navegador. O conteúdo não é lido
 * pelo app: ele usa o endereço, para pedir o tom de quem canta, e o texto que a própria pessoa copiar e
 * mandar colar. O microfone continua ouvindo.
 */
@CapacitorPlugin(name = "CifraClub")
public class CifraClubPlugin extends Plugin {
    private Dialog janela;
    private WebView web;
    private TextView titulo, dica;
    private Button colar;
    private ClipboardManager.OnPrimaryClipChangedListener copiou;
    private String busca;
    private Integer tom;
    private final Set<String> comTom = new HashSet<>(); // o tom é pedido uma vez por página: depois manda quem toca

    private static boolean doSite(Uri u) {
        String h = u.getHost();
        return "https".equals(u.getScheme()) && h != null && (h.equals("cifraclub.com.br") || h.endsWith(".cifraclub.com.br"));
    }

    /** pagina (opcional), busca, tom (0 = Lá, opcional), nome: texto da barra, colar: mostra o botão que leva ao app a cifra copiada. */
    @PluginMethod
    public void abrir(PluginCall call) {
        final String pagina = call.getString("pagina"), procura = call.getString("busca"), nome = call.getString("nome", "Cifra Club");
        final Integer numero = call.getInt("tom");
        final int copia = call.getBoolean("colar", false) ? View.VISIBLE : View.GONE;
        if (procura == null || !doSite(Uri.parse(procura)) || (pagina != null && !doSite(Uri.parse(pagina)))) { call.reject("endereco"); return; }
        getActivity().runOnUiThread(() -> {
            try {
                if (janela == null) montar();
                busca = procura; tom = numero; comTom.clear();
                titulo.setText(nome); colar.setVisibility(copia); dica.setVisibility(copia); escutarCopia(copia == View.VISIBLE);
                web.loadUrl(pagina != null ? pagina : procura);
                janela.show();
                call.resolve();
            } catch (Exception e) { fechar(); call.reject(String.valueOf(e.getMessage())); }
        });
    }

    @PluginMethod
    public void fechar(PluginCall call) { getActivity().runOnUiThread(() -> { fechar(); call.resolve(); }); }

    @PluginMethod
    public void avisar(PluginCall call) {
        final String texto = call.getString("texto", "");
        getActivity().runOnUiThread(() -> { Toast.makeText(getActivity(), texto, Toast.LENGTH_LONG).show(); call.resolve(); });
    }

    private ClipboardManager area() { return (ClipboardManager) getActivity().getSystemService(Context.CLIPBOARD_SERVICE); }
    /** Enquanto a página está aberta para copiar, a cópia feita pela pessoa já entra no app. */
    private void escutarCopia(boolean sim) {
        if (copiou != null) area().removePrimaryClipChangedListener(copiou);
        copiou = sim ? () -> { if (web != null) web.post(() -> { if (janela != null && janela.isShowing()) entregar(); }); } : null;
        if (sim) area().addPrimaryClipChangedListener(copiou);
    }
    /** Entrega ao app o que a pessoa copiou. */
    private void entregar() {
        ClipData c = area().getPrimaryClip();
        CharSequence t = c == null || c.getItemCount() == 0 ? null : c.getItemAt(0).getText();
        JSObject o = new JSObject();
        o.put("texto", t == null ? "" : t.toString());
        o.put("url", web == null || web.getUrl() == null ? "" : web.getUrl());
        o.put("titulo", web == null || web.getTitle() == null ? "" : web.getTitle());
        notifyListeners("colar", o);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void montar() {
        janela = new Dialog(getActivity(), android.R.style.Theme_Material_NoActionBar);
        LinearLayout tudo = new LinearLayout(getActivity()), barra = new LinearLayout(getActivity());
        tudo.setOrientation(LinearLayout.VERTICAL);
        tudo.setBackgroundColor(Color.parseColor("#260d18"));
        barra.setGravity(Gravity.CENTER_VERTICAL);
        Button voltar = new Button(getActivity(), null, android.R.attr.borderlessButtonStyle);
        voltar.setText("Fechar"); voltar.setAllCaps(false); voltar.setTextColor(Color.parseColor("#ff9d7f"));
        voltar.setOnClickListener((v) -> fechar());
        titulo = new TextView(getActivity());
        titulo.setTextColor(Color.parseColor("#ffeff0")); titulo.setTextSize(16); titulo.setSingleLine(true);
        titulo.setEllipsize(android.text.TextUtils.TruncateAt.END);
        barra.addView(voltar);
        barra.addView(titulo, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        colar = new Button(getActivity(), null, android.R.attr.borderlessButtonStyle);
        colar.setText("Colar no app"); colar.setAllCaps(false); colar.setTextColor(Color.parseColor("#ff9d7f"));
        colar.setOnClickListener((v) -> entregar());
        barra.addView(colar);
        dica = new TextView(getActivity());
        dica.setText("Segure o dedo na letra e toque em “Copiar toda a cifra”. Ela entra sozinha no app.");
        dica.setTextColor(Color.parseColor("#ffeff0")); dica.setTextSize(14);
        int m = Math.round(16 * getActivity().getResources().getDisplayMetrics().density);
        dica.setPadding(m, 0, m, m / 2);
        web = new WebView(getActivity());
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (!r.isForMainFrame() || doSite(r.getUrl())) return false;
                // Anúncio ou link para fora: só com toque, e no navegador do celular.
                String s = r.getUrl().getScheme();
                if (r.hasGesture() && ("https".equals(s) || "http".equals(s))) {
                    try { getActivity().startActivity(new Intent(Intent.ACTION_VIEW, r.getUrl())); } catch (Exception e) { /* sem navegador */ }
                }
                return true;
            }
            @Override
            public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                // A música não está no endereço provável: abre a busca do próprio site.
                if (r.isForMainFrame() && e.getStatusCode() == 404 && r.getUrl().getPath() != null && r.getUrl().getPath().length() > 1) v.post(() -> { if (web != null) web.loadUrl(busca); });
            }
            @Override
            public void doUpdateVisitedHistory(WebView v, String url, boolean recarga) {
                // Escolheu uma música na busca: pede a mesma página no tom de quem canta.
                Uri u = Uri.parse(url);
                List<String> p = u.getPathSegments();
                if (tom == null || p.size() != 2 || !doSite(u) || !comTom.add(u.getPath()) || u.getQueryParameter("keyShape") != null) return;
                final String novo = u.buildUpon().appendQueryParameter("keyShape", String.valueOf(tom)).build().toString();
                v.post(() -> { if (web != null) web.loadUrl(novo); });
            }
        });
        tudo.addView(barra);
        tudo.addView(dica);
        tudo.addView(web, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        ViewCompat.setOnApplyWindowInsetsListener(tudo, (v, i) -> {
            Insets b = i.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(b.left, b.top, b.right, b.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        janela.setContentView(tudo);
        janela.setOnKeyListener((d, tecla, ev) -> {
            if (tecla != KeyEvent.KEYCODE_BACK) return false;
            if (ev.getAction() == KeyEvent.ACTION_UP) { if (web != null && web.canGoBack()) web.goBack(); else fechar(); }
            return true;
        });
        janela.setOnDismissListener((d) -> soltar());
        if (janela.getWindow() != null) janela.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }

    private void fechar() { if (janela != null && janela.isShowing()) janela.dismiss(); else soltar(); }
    private void soltar() {
        if (web != null) { ((ViewGroup) web.getParent()).removeView(web); web.destroy(); }
        escutarCopia(false);
        if (janela != null) notifyListeners("fechou", new JSObject());
        web = null; janela = null; titulo = null; dica = null; colar = null;
    }

    @Override
    protected void handleOnDestroy() { fechar(); }
}
