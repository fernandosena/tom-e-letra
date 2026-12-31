package br.com.tomeletra.app;

import android.annotation.SuppressLint;
import android.app.Dialog;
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
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Mostra a página real do Cifra Club por cima do app, como um navegador. O conteúdo não é lido nem
 * copiado: só o endereço é usado, para pedir o tom de quem canta. O microfone continua ouvindo.
 */
@CapacitorPlugin(name = "CifraClub")
public class CifraClubPlugin extends Plugin {
    private Dialog janela;
    private WebView web;
    private TextView titulo;
    private String busca;
    private Integer tom;
    private final Set<String> comTom = new HashSet<>(); // o tom é pedido uma vez por página: depois manda quem toca

    private static boolean doSite(Uri u) {
        String h = u.getHost();
        return "https".equals(u.getScheme()) && h != null && (h.equals("cifraclub.com.br") || h.endsWith(".cifraclub.com.br"));
    }

    /** pagina (opcional), busca, tom (0 = Lá, opcional), nome: texto da barra. */
    @PluginMethod
    public void abrir(PluginCall call) {
        final String pagina = call.getString("pagina"), procura = call.getString("busca"), nome = call.getString("nome", "Cifra Club");
        final Integer numero = call.getInt("tom");
        if (procura == null || !doSite(Uri.parse(procura)) || (pagina != null && !doSite(Uri.parse(pagina)))) { call.reject("endereco"); return; }
        getActivity().runOnUiThread(() -> {
            try {
                if (janela == null) montar();
                busca = procura; tom = numero; comTom.clear();
                titulo.setText(nome);
                web.loadUrl(pagina != null ? pagina : procura);
                janela.show();
                call.resolve();
            } catch (Exception e) { fechar(); call.reject(String.valueOf(e.getMessage())); }
        });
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
        web = null; janela = null; titulo = null;
    }

    @Override
    protected void handleOnDestroy() { fechar(); }
}
