package nl.cyclusradar.app;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.webkit.*;
import android.view.*;
import android.widget.*;
import java.text.DateFormat;
import java.util.Date;

public class MainActivity extends Activity {
    WebView web; TextView status;
    int dp(int px){return Math.round(px*getResources().getDisplayMetrics().density);}
    @Override public void onCreate(Bundle b){
        super.onCreate(b);
        LinearLayout root=new LinearLayout(this);root.setOrientation(1);root.setBackgroundColor(Site.BLUE);
        root.setOnApplyWindowInsetsListener((v,in)->{v.setPadding(in.getSystemWindowInsetLeft(),in.getSystemWindowInsetTop(),in.getSystemWindowInsetRight(),in.getSystemWindowInsetBottom());return in;});
        LinearLayout bar=new LinearLayout(this);bar.setGravity(Gravity.CENTER_VERTICAL);bar.setPadding(dp(9),0,dp(6),0);
        TextView title=new TextView(this);title.setText("◈  CYCLUSRADAR");title.setTextColor(Site.LIGHT);title.setTextSize(15);
        bar.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        Button reload=new Button(this);reload.setText("Ververs");reload.setTextSize(12);reload.setOnClickListener(v->web.reload());bar.addView(reload);
        Button alerts=new Button(this);alerts.setText("Alerts");alerts.setTextSize(12);alerts.setTextColor(Site.ORANGE);alerts.setOnClickListener(v->openAlerts(null));bar.addView(alerts);root.addView(bar);
        status=new TextView(this);status.setPadding(dp(12),0,dp(12),dp(4));status.setVisibility(View.GONE);status.setTextColor(Site.ORANGE);root.addView(status);
        web=new WebView(this);root.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);
        web.setBackgroundColor(Site.BLUE);WebSettings s=web.getSettings();s.setUserAgentString(s.getUserAgentString()+" CyclusRadarAndroid/1.0");s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest req){
                Uri uri=req.getUrl();
                if("cyclusradar".equals(uri.getScheme())&&"alerts".equals(uri.getHost())){openAlerts(uri.getQueryParameter("type"));return true;}
                if(Site.belongs(uri)&&!uri.getPath().endsWith(".apk"))return false;
                if("https".equals(uri.getScheme()))try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}catch(ActivityNotFoundException ignored){}
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest req){
                if(!"GET".equals(req.getMethod())||!Site.belongs(req.getUrl()))return null;
                return Site.intercept(MainActivity.this,req.getUrl(),req.isForMainFrame(),(off,ts)->runOnUiThread(()->{
                    if(isFinishing()||isDestroyed())return;
                    status.setVisibility(off?View.VISIBLE:View.GONE);
                    if(off)status.setText(ts>0?"Offline · opgeslagen "+DateFormat.getDateTimeInstance().format(new Date(ts)):ts<0?"Offline · meegeleverde momentopname":"Offline · nog geen opgeslagen pagina");
                }));
            }
        });
        String section=getIntent().getStringExtra("section");
        if(b==null||web.restoreState(b)==null)web.loadUrl(Site.BASE+safeHash(section));
        AlertJob.schedule(this);
    }
    static String safeHash(String s){return s!=null&&s.matches("price|score|floor|phase|top")?"#"+s:"";}
    void openAlerts(String type){Intent intent=new Intent(this,AlertsActivity.class);if(type!=null)intent.putExtra("type",type);startActivity(intent);}
    @Override public void onNewIntent(Intent i){super.onNewIntent(i);setIntent(i);web.loadUrl(Site.BASE+safeHash(i.getStringExtra("section")));}
    @Override protected void onSaveInstanceState(Bundle b){super.onSaveInstanceState(b);web.saveState(b);}
    @Override public void onBackPressed(){if(web.canGoBack())web.goBack();else super.onBackPressed();}
}
