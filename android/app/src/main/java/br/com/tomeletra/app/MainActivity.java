package br.com.tomeletra.app;

import android.os.Bundle;
import android.view.WindowManager;
import android.graphics.Color;
import androidx.activity.EdgeToEdge;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TranscreverPlugin.class);
        registerPlugin(CifraClubPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this, SystemBarStyle.dark(Color.TRANSPARENT), SystemBarStyle.dark(Color.TRANSPARENT));
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // a cifra não pode apagar no culto
        // Voltar: da cifra ou do formulário para a tela anterior; nas telas principais, sai do app.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                getBridge().getWebView().evaluateJavascript(
                    "(function(){var d=!!(history.state&&history.state.dentro);if(d)history.back();return d})()",
                    (dentro) -> { if (!"true".equals(dentro)) moveTaskToBack(true); });
            }
        });
    }
}
