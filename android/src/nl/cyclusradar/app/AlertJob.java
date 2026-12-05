package nl.cyclusradar.app;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.os.*;
import org.json.*;
import java.time.*;

public class AlertJob extends JobService {
    private static final String CHANNEL="radar_alerts";
    private static final int ID=4128;
    private Thread task;
    static void schedule(Context c){
        JobScheduler js=c.getSystemService(JobScheduler.class);
        if(!Rules.hasEnabled(c)){js.cancel(ID);return;}
        if(js.getPendingJob(ID)==null)js.schedule(new JobInfo.Builder(ID,new ComponentName(c,AlertJob.class)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setPeriodic(15*60*1000L).build());
    }
    @Override public boolean onStartJob(JobParameters p){
        task=new Thread(()->{try{check(this);}finally{if(!Thread.currentThread().isInterrupted())jobFinished(p,false);}},"radar-alerts");task.start();return true;
    }
    @Override public boolean onStopJob(JobParameters p){if(task!=null)task.interrupt();return true;}
    static synchronized void check(Context c){
        if(!Rules.hasEnabled(c))return;
        JSONArray list=Rules.all(c);boolean news=false,prices=false;
        for(int i=0;i<list.length();i++){JSONObject r=list.optJSONObject(i);if(r==null||!r.optBoolean("on"))continue;if("price".equals(r.optString("type")))prices=true;else news=true;}
        JSONObject data=null;double ticker=Double.NaN;
        LocalDate today=LocalDate.now(ZoneOffset.UTC);
        if(news)try{
            JSONObject raw=new JSONObject(Site.json(Site.BASE+"radar.json"));
            LocalDate asof=LocalDate.parse(raw.getString("asOf").substring(0,10));
            if(!asof.isBefore(today.minusDays(3))&&!asof.isAfter(today))data=raw;
        }catch(Exception ignored){}
        if(prices)try{
            JSONObject raw=new JSONObject(Site.json("https://api.kraken.com/0/public/Ticker?pair=XBTUSD"));
            JSONObject result=raw.getJSONObject("result");ticker=result.getJSONObject(result.keys().next()).getJSONArray("c").getDouble(0);
        }catch(Exception ignored){}
        for(int i=0;i<list.length();i++){
            if(Thread.currentThread().isInterrupted())return;
            JSONObject r=list.optJSONObject(i);if(r==null||!r.optBoolean("on"))continue;
            String id=r.optString("id"),type=r.optString("type"),dir=r.optString("direction");
            String detail;boolean active;
            if(type.equals("price")||type.equals("score")||type.equals("distance")){
                double val=ticker;
                if(!type.equals("price")){
                    if(data==null)continue;double floor=data.optDouble("floor"),price=data.optDouble("price");
                    val=type.equals("score")?data.optDouble("score"):(floor>0?Math.abs(price/floor-1)*100:Double.NaN);
                }
                if(!Double.isFinite(val))continue;
                double target=r.optDouble("value"); active=dir.equals("under")?val<target:val>target;
                detail=type.equals("price")?"BTC $"+Rules.format(val):Rules.format(val)+"% · "+data.optString("asOf");
            }else if(type.equals("regime")){
                if(data==null)continue;String regime=data.optString("regime");
                if(!"Bull".equalsIgnoreCase(regime)&&!"Bear".equalsIgnoreCase(regime))continue;
                active=dir.equalsIgnoreCase(regime);detail=regime+" · "+data.optString("asOf");
            }else if(type.equals("top")){
                if(data==null)continue;
                try{LocalDate start=LocalDate.parse(data.getString("topStart")),end=LocalDate.parse(data.getString("topEnd"));active=!today.isBefore(start)&&!today.isAfter(end);detail=start+" – "+end;}catch(Exception e){continue;}
            }else continue;
            // Each observation advances only this rule's own state. First observation establishes a baseline.
            if(!enabled(c,id))continue;
            SharedPreferences prefs=Rules.prefs(c);String key="last."+id;
            if(active&&prefs.contains(key)&&!prefs.getBoolean(key,false))notify(c,id,Rules.label(r),detail,Rules.section(type));
            prefs.edit().putBoolean(key,active).apply();
        }
    }
    private static boolean enabled(Context c,String id){JSONArray rules=Rules.all(c);for(int i=0;i<rules.length();i++){JSONObject r=rules.optJSONObject(i);if(r!=null&&id.equals(r.optString("id")))return r.optBoolean("on");}return false;}
    static void notify(Context c,String id,String title,String text,String section){
        if(Build.VERSION.SDK_INT>=33&&c.checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=PackageManager.PERMISSION_GRANTED)return;
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Cyclusradar-alerts",NotificationManager.IMPORTANCE_DEFAULT));
        Intent click=new Intent(c,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP).putExtra("section",section);
        PendingIntent pi=PendingIntent.getActivity(c,id.hashCode(),click,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
        nm.notify(id,1,new Notification.Builder(c,CHANNEL).setSmallIcon(R.drawable.notice).setContentTitle(title).setContentText(text).setColor(Site.ORANGE).setContentIntent(pi).setAutoCancel(true).build());
    }
}
