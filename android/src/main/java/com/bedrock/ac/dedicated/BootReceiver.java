package com.bedrock.ac.dedicated;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/** 开机 / 覆盖安装后自动恢复保护（仅个人版：autoBoot=true 且用户开着保护时生效）。 */
public final class BootReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context, Intent intent) {
        SharedPreferences p = context.getSharedPreferences("bedrockac_client", Context.MODE_PRIVATE);
        if (!p.getBoolean("autoBoot", false) || !p.getBoolean("enabled", false)) return;
        try {
            Intent svc = new Intent(context, GuardService.class);
            svc.setAction(GuardService.ACTION_START);
            if (Build.VERSION.SDK_INT >= 26) context.startForegroundService(svc); else context.startService(svc);
        } catch (Throwable ignored) { }
    }
}
