package nl.cyclusradar.app;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.util.UUID;

public class AlertsActivity extends Activity {
    LinearLayout list,root; ScrollView scroll;
    int dp(int px){return Math.round(px*getResources().getDisplayMetrics().density);}
    TextView text(String s,int size){TextView v=new TextView(this);v.setText(s);v.setTextSize(size);v.setTextColor(0xffdeeeff);return v;}
    Button button(String s){Button b=new Button(this);b.setText(s);b.setAllCaps(false);return b;}
    @Override public void onCreate(Bundle b){
        super.onCreate(b);scroll=new ScrollView(this);scroll.setFillViewport(true);scroll.setBackgroundColor(Site.BLUE);
        scroll.setOnApplyWindowInsetsListener((v,in)->{v.setPadding(in.getSystemWindowInsetLeft(),in.getSystemWindowInsetTop(),in.getSystemWindowInsetRight(),in.getSystemWindowInsetBottom());return in;});
        root=new LinearLayout(this);root.setOrientation(1);root.setPadding(dp(18),dp(12),dp(18),dp(20));scroll.addView(root);setContentView(scroll);
        LinearLayout nav=new LinearLayout(this);Button back=button("Terug");back.setOnClickListener(v->finish());nav.addView(back);root.addView(nav);
        root.addView(text("Lokale alerts",29));root.addView(text("Je toestel controleert prijs en radargegevens periodiek. Een melding verschijnt wanneer de gemeten waarde je grens passeert. Korte uitschieters kunnen tussen controles vallen.",15));
        Button add=button("＋ Nieuwe alert");add.setTextColor(Site.ORANGE);add.setOnClickListener(v->editor(0));root.addView(add);
        list=new LinearLayout(this);list.setOrientation(1);root.addView(list);showRules();
        String incoming=getIntent().getStringExtra("type");if(b==null&&Rules.idx(incoming)>=0)editor(Rules.idx(incoming));
    }
    void showRules(){
        list.removeAllViews();NotificationManager nm=getSystemService(NotificationManager.class);
        if(!nm.areNotificationsEnabled()){
            Button enable=button("Meldingen toestaan");enable.setOnClickListener(v->permission());list.addView(enable);
        }
        JSONArray rules=Rules.all(this);
        if(rules.length()==0)list.addView(text("Nog geen alerts ingesteld.",16));
        for(int i=0;i<rules.length();i++){
            final JSONObject r=rules.optJSONObject(i);if(r==null)continue;final String id=r.optString("id");
            LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setPadding(0,dp(9),0,dp(9));
            Switch on=new Switch(this);on.setText(Rules.label(r));on.setTextSize(15);on.setChecked(r.optBoolean("on"));row.addView(on,new LinearLayout.LayoutParams(0,-2,1));
            on.setOnCheckedChangeListener((w,value)->{try{r.put("on",value);Rules.prefs(this).edit().remove("last."+id).apply();Rules.save(this,rules);if(value)sample();}catch(JSONException ignored){}});
            Button del=button("Wis");del.setContentDescription("Verwijder "+Rules.label(r));del.setOnClickListener(v->new AlertDialog.Builder(this).setMessage("Deze alert verwijderen?").setNegativeButton("Annuleren",null).setPositiveButton("Verwijderen",(di,which)->{
                JSONArray keep=new JSONArray();JSONArray current=Rules.all(this);for(int j=0;j<current.length();j++)if(!id.equals(current.optJSONObject(j).optString("id")))keep.put(current.optJSONObject(j));
                Rules.save(this,keep);Rules.prefs(this).edit().remove("last."+id).apply();showRules();
            }).show());row.addView(del);list.addView(row);
        }
    }
    void sample(){new Thread(()->AlertJob.check(this),"radar-initial-check").start();}
    void permission(){
        if(Build.VERSION.SDK_INT>=33&&!shouldShowRequestPermissionRationale("android.permission.POST_NOTIFICATIONS")&&Rules.prefs(this).getBoolean("requested",false)){openSystem();return;}
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED){
            Rules.prefs(this).edit().putBoolean("requested",true).apply();
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},29);
        }else openSystem();
    }
    void openSystem(){startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));}
    @Override public void onRequestPermissionsResult(int code,String[] p,int[] result){super.onRequestPermissionsResult(code,p,result);showRules();}
    @Override public void onResume(){super.onResume();if(list!=null)showRules();}
    void options(Spinner spin,String[] items){ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,items);a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);spin.setAdapter(a);}
    void editor(int initial){
        LinearLayout form=new LinearLayout(this);form.setOrientation(1);form.setPadding(dp(20),dp(8),dp(20),0);
        Spinner type=new Spinner(this);options(type,Rules.LABELS);form.addView(type);
        Spinner direction=new Spinner(this);form.addView(direction);
        EditText amount=new EditText(this);amount.setSingleLine(true);amount.setInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_FLAG_DECIMAL);form.addView(amount);
        type.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
            public void onNothingSelected(AdapterView<?> v){}
            public void onItemSelected(AdapterView<?> v,View item,int pos,long id){
                options(direction,pos==3?new String[]{"Bull","Bear"}:new String[]{"Daalt onder","Stijgt boven"});
                direction.setSelection(pos==1?1:0);direction.setVisibility(pos==4?View.GONE:View.VISIBLE);amount.setVisibility(pos<3?View.VISIBLE:View.GONE);amount.setHint(pos==0?"Koers in USD":"Percentage");amount.setText(pos==0?"40000":pos==1?"70":"5");
            }
        });type.setSelection(initial);
        AlertDialog diag=new AlertDialog.Builder(this).setTitle("Nieuwe alert").setView(form).setNegativeButton("Annuleren",null).setPositiveButton("Opslaan",null).create();
        diag.setOnShowListener(x->diag.getButton(-1).setOnClickListener(v->{
            int pos=type.getSelectedItemPosition();double val=0;
            if(pos<3)try{val=Double.parseDouble(amount.getText().toString().trim().replace(',','.'));if(!Double.isFinite(val)||val<=0||(pos==1&&val>100))throw new NumberFormatException();}catch(NumberFormatException e){amount.setError(pos==1?"Kies een percentage van 0 tot 100":"Vul een positieve grens in");return;}
            try{
                JSONObject r=new JSONObject();r.put("id",UUID.randomUUID().toString());r.put("type",Rules.TYPES[pos]);r.put("direction",pos==3?(direction.getSelectedItemPosition()==0?"Bull":"Bear"):(direction.getSelectedItemPosition()==0?"under":"over"));r.put("value",val);r.put("on",true);JSONArray all=Rules.all(this);all.put(r);Rules.save(this,all);sample();diag.dismiss();showRules();
                if(Build.VERSION.SDK_INT>=33&&!getSystemService(NotificationManager.class).areNotificationsEnabled()&&!Rules.prefs(this).getBoolean("requested",false))permission();
            }catch(JSONException e){amount.setError("Opslaan mislukt");}
        }));diag.show();
    }
}
