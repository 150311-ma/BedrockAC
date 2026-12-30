"""生成 Android / Nukkit 的编译期占位类，用于在没有 SDK 的机器上 javac 校验全部源码。

用法: python tools/gen_stubs.py build/stubs
注意: 占位类只进 build/stubs，不进任何交付 jar；运行期由真实 SDK / 服务端提供。
"""
import pathlib
import sys

STUBS = {
    # ---------------- Android SDK ----------------
    "android/content/Context.java": """package android.content;
public class Context {
    public static final String SENSOR_SERVICE = "sensor";
    public Context getApplicationContext() { return this; }
    public Object getSystemService(String name) { return null; }
    public android.content.pm.PackageManager getPackageManager() { return null; }
    public String getPackageName() { return ""; }
    public String getPackageCodePath() { return ""; }
    public Object getContentResolver() { return null; }
    public android.content.pm.ApplicationInfo getApplicationInfo() { return null; }
}
""",
    "android/provider/Settings.java": """package android.provider;
public class Settings {
    public static class Secure {
        public static final String ANDROID_ID = "android_id";
        public static String getString(Object resolver, String name) { return ""; }
    }
}
""",
    "android/content/pm/PackageManager.java": """package android.content.pm;
public class PackageManager {
    public static final int GET_SIGNATURES = 64;
    public PackageInfo getPackageInfo(String pkg, int flags) { return null; }
}
""",
    "android/content/pm/PackageInfo.java": """package android.content.pm;
public class PackageInfo { public Signature[] signatures; }
""",
    "android/content/pm/Signature.java": """package android.content.pm;
public class Signature { public byte[] toByteArray() { return new byte[0]; } }
""",
    "android/hardware/Sensor.java": """package android.hardware;
public class Sensor { public static final int TYPE_ACCELEROMETER = 1; }
""",
    "android/hardware/SensorEvent.java": """package android.hardware;
public class SensorEvent { public float[] values; }
""",
    "android/hardware/SensorEventListener.java": """package android.hardware;
public interface SensorEventListener {
    void onSensorChanged(SensorEvent event);
    void onAccuracyChanged(Sensor sensor, int accuracy);
}
""",
    "android/hardware/SensorManager.java": """package android.hardware;
public class SensorManager {
    public static final int SENSOR_DELAY_GAME = 20000;
    public Sensor getDefaultSensor(int type) { return null; }
    public boolean registerListener(SensorEventListener l, Sensor s, int rate) { return false; }
    public void unregisterListener(SensorEventListener l) { }
}
""",
    "android/os/Build.java": """package android.os;
public class Build {
    public static String MODEL, BRAND, MANUFACTURER, DEVICE, PRODUCT, HARDWARE, FINGERPRINT, TAGS, DISPLAY;
    public static class VERSION { public static int SDK_INT; }
}
""",
    "android/os/Debug.java": """package android.os;
public class Debug {
    public static boolean isDebuggerConnected() { return false; }
    public static boolean waitingForDebugger() { return false; }
}
""",
    "android/content/pm/ApplicationInfo.java": """package android.content.pm;
public class ApplicationInfo {
    public static final int FLAG_DEBUGGABLE = 2;
    public int flags;
}
""",
    "android/os/SystemClock.java": """package android.os;
public class SystemClock { public static long elapsedRealtime() { return 0; } }
""",
    "android/os/Process.java": """package android.os;
public class Process { public static int myPid() { return 0; } }
""",
    "android/util/Log.java": """package android.util;
public class Log {
    public static int i(String tag, String msg) { return 0; }
    public static int w(String tag, String msg) { return 0; }
}
""",
    # ---------------- Nukkit / PowerNukkit / Moonlight ----------------
    "cn/nukkit/Player.java": """package cn.nukkit;
public class Player {
    public String getName() { return ""; }
    public String getDisplayName() { return ""; }
    public double getX() { return 0; }
    public double getY() { return 0; }
    public double getZ() { return 0; }
    public double getYaw() { return 0; }
    public double getPitch() { return 0; }
    public boolean isOnGround() { return false; }
    public boolean isFlying() { return false; }
    public boolean isSprinting() { return false; }
    public boolean isSwimming() { return false; }
    public boolean isInsideWater() { return false; }
    public boolean isInWater() { return false; }
    public boolean isRiding() { return false; }
    public boolean isGliding() { return false; }
    public int getGamemode() { return 0; }
    public void sendMessage(String msg) { }
    public void kick(String reason) { }
}
""",
    "cn/nukkit/level/Location.java": """package cn.nukkit.level;
public class Location {
    public double getX() { return 0; }
    public double getY() { return 0; }
    public double getZ() { return 0; }
    public double getYaw() { return 0; }
    public double getPitch() { return 0; }
}
""",
    "cn/nukkit/command/CommandSender.java": """package cn.nukkit.command;
public interface CommandSender { void sendMessage(String message); }
""",
    "cn/nukkit/command/Command.java": """package cn.nukkit.command;
public class Command { public Command(String name) { } }
""",
    "cn/nukkit/event/Listener.java": """package cn.nukkit.event;
public interface Listener { }
""",
    "cn/nukkit/event/EventHandler.java": """package cn.nukkit.event;
import java.lang.annotation.*;
@Retention(RetentionPolicy.RUNTIME)
@Target(ElementType.METHOD)
public @interface EventHandler { }
""",
    "cn/nukkit/event/player/PlayerJoinEvent.java": """package cn.nukkit.event.player;
import cn.nukkit.Player;
public class PlayerJoinEvent { public Player getPlayer() { return null; } }
""",
    "cn/nukkit/event/player/PlayerQuitEvent.java": """package cn.nukkit.event.player;
import cn.nukkit.Player;
public class PlayerQuitEvent { public Player getPlayer() { return null; } }
""",
    "cn/nukkit/event/player/PlayerMoveEvent.java": """package cn.nukkit.event.player;
import cn.nukkit.Player;
import cn.nukkit.level.Location;
public class PlayerMoveEvent {
    public Player getPlayer() { return null; }
    public Location getTo() { return null; }
    public Location getFrom() { return null; }
}
""",
    "cn/nukkit/event/server/DataPacketReceiveEvent.java": """package cn.nukkit.event.server;
import cn.nukkit.Player;
import cn.nukkit.network.protocol.DataPacket;
public class DataPacketReceiveEvent {
    public Player getPlayer() { return null; }
    public DataPacket getPacket() { return null; }
}
""",
    "cn/nukkit/network/protocol/DataPacket.java": """package cn.nukkit.network.protocol;
public class DataPacket { }
""",
    "cn/nukkit/network/protocol/MovePlayerPacket.java": """package cn.nukkit.network.protocol;
public class MovePlayerPacket extends DataPacket { }
""",
    "cn/nukkit/plugin/PluginBase.java": """package cn.nukkit.plugin;
import cn.nukkit.Server;
import cn.nukkit.command.Command;
import cn.nukkit.command.CommandSender;
import cn.nukkit.utils.Logger;
import java.io.File;
public class PluginBase {
    public void onEnable() { }
    public void onDisable() { }
    public File getDataFolder() { return new File("."); }
    public Server getServer() { return null; }
    public Logger getLogger() { return null; }
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) { return false; }
}
""",
    "cn/nukkit/Server.java": """package cn.nukkit;
import cn.nukkit.plugin.PluginManager;
public class Server {
    public static Server getInstance() { return null; }
    public PluginManager getPluginManager() { return null; }
    public Player getPlayer(String name) { return null; }
}
""",
    "cn/nukkit/plugin/PluginManager.java": """package cn.nukkit.plugin;
import cn.nukkit.event.Listener;
public class PluginManager { public void registerEvents(Listener listener, Object plugin) { } }
""",
    "cn/nukkit/utils/Logger.java": """package cn.nukkit.utils;
public class Logger {
    public void info(String msg) { }
    public void warning(String msg) { }
}
""",
}


def main():
    out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else "build/stubs")
    for rel, body in STUBS.items():
        p = out / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(body, encoding="utf-8")
    print(f"generated {len(STUBS)} stubs -> {out}")


if __name__ == "__main__":
    main()
