package br.com.tomeletra.app;

import android.content.Intent;
import android.media.AudioFormat;
import android.os.Build;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.OutputStream;
import java.util.ArrayList;

/**
 * Entrega um trecho de áudio já captado ao reconhecedor de voz do Android e devolve o texto.
 * Só é chamado para músicas fora da lista: o modelo embutido só entende letras que já conhece.
 */
@CapacitorPlugin(name = "Transcrever")
public class TranscreverPlugin extends Plugin {
    private SpeechRecognizer rec;

    @PluginMethod
    public void disponivel(PluginCall call) {
        boolean sim = Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isRecognitionAvailable(getContext());
        call.resolve(new JSObject().put("sim", sim));
    }

    /** audio: PCM 16 bits mono 16 kHz em base64. */
    @PluginMethod
    public void transcrever(PluginCall call) {
        String b64 = call.getString("audio");
        if (Build.VERSION.SDK_INT < 33 || b64 == null) { call.reject("indisponivel"); return; }
        final byte[] pcm = Base64.decode(b64, Base64.DEFAULT);
        getActivity().runOnUiThread(() -> {
            try {
                if (rec != null) rec.destroy();
                final ParcelFileDescriptor[] cano = ParcelFileDescriptor.createPipe();
                rec = SpeechRecognizer.createSpeechRecognizer(getContext());
                final SpeechRecognizer meu = rec;
                final StringBuilder texto = new StringBuilder();
                final String[] parcial = { "" };
                rec.setRecognitionListener(new RecognitionListener() {
                    private boolean fim = false;
                    private String melhor(Bundle b) {
                        ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                        return l == null || l.isEmpty() ? "" : l.get(0);
                    }
                    private void acabar(int erro) {
                        if (fim) return;
                        fim = true;
                        texto.append(' ').append(parcial[0]);
                        call.resolve(new JSObject().put("texto", texto.toString().trim()).put("erro", erro));
                        try { cano[0].close(); } catch (Exception e) { /* já fechado */ }
                        meu.destroy();
                        if (rec == meu) rec = null;
                    }
                    @Override public void onResults(Bundle b) { texto.append(' ').append(melhor(b)); parcial[0] = ""; acabar(0); }
                    @Override public void onSegmentResults(Bundle b) { texto.append(' ').append(melhor(b)); parcial[0] = ""; }
                    @Override public void onEndOfSegmentedSession() { acabar(0); }
                    @Override public void onPartialResults(Bundle b) { String p = melhor(b); if (!p.isEmpty()) parcial[0] = p; }
                    @Override public void onError(int e) { acabar(e); }
                    @Override public void onReadyForSpeech(Bundle b) {}
                    @Override public void onBeginningOfSpeech() {}
                    @Override public void onRmsChanged(float v) {}
                    @Override public void onBufferReceived(byte[] b) {}
                    @Override public void onEndOfSpeech() {}
                    @Override public void onEvent(int t, Bundle b) {}
                });
                Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, call.getString("idioma", "pt-BR"))
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, cano[0])
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
                    .putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, 16000)
                    .putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE);
                rec.startListening(i);
                new Thread(() -> {
                    try (OutputStream o = new ParcelFileDescriptor.AutoCloseOutputStream(cano[1])) {
                        // Em ritmo controlado: tudo de uma vez estoura o buffer do reconhecedor.
                        final int passo = 3200, ritmo = call.getInt("ritmo", 3); // 0,1 s de áudio por vez
                        for (int k = 0; k < pcm.length; k += passo) { o.write(pcm, k, Math.min(passo, pcm.length - k)); Thread.sleep(100 / ritmo); }
                    }
                    catch (Exception e) { /* o reconhecedor encerrou antes */ }
                }).start();
            } catch (Exception e) { call.reject(String.valueOf(e.getMessage())); }
        });
    }

    @Override
    protected void handleOnDestroy() { if (rec != null) rec.destroy(); }
}
