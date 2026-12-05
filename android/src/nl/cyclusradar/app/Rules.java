package nl.cyclusradar.app;

import android.content.*;
import org.json.*;
import java.util.Locale;

final class Rules {
    static final String[] TYPES={"price","score","distance","regime","top"};
    static final String[] LABELS={"BTC-koers (USD)","Bodemscore (%)","Afstand tot bodemrichtprijs (%)","Marktfase","Topvenster"};
    static int idx(String t){for(int i=0;i<TYPES.length;i++)if(TYPES[i].equals(t))return i;return -1;}
    static SharedPreferences prefs(Context c){return c.getSharedPreferences("alerts",Context.MODE_PRIVATE);}
    static JSONArray all(Context c){try{return new JSONArray(prefs(c).getString("rules","[]"));}catch(JSONException e){return new JSONArray();}}
    static boolean hasEnabled(Context c){JSONArray a=all(c);for(int i=0;i<a.length();i++){JSONObject r=a.optJSONObject(i);if(r!=null&&r.optBoolean("on"))return true;}return false;}
    static void save(Context c,JSONArray a){prefs(c).edit().putString("rules",a.toString()).apply();AlertJob.schedule(c);}
    static String label(JSONObject r){
        String t=r.optString("type"),dir=r.optString("direction");int i=idx(t);if(i<0)return "Onbekende regel";
        if(i==3)return "Marktfase wordt "+dir;
        if(i==4)return "Topvenster gaat open";
        return LABELS[i]+" "+("under".equals(dir)?"onder":"boven")+" "+format(r.optDouble("value"));
    }
    static String format(double x){return String.format(Locale.forLanguageTag("nl-NL"),"%,.2f",x);}
    static String section(String t){return t.equals("distance")?"floor":t.equals("regime")?"phase":t;}
}
