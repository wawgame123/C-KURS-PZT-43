package by.ggpk.raspisanie;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkInfo;

import java.net.NetworkInterface;
import java.util.Collections;
import java.util.Locale;

public final class VpnMonitor {
    private VpnMonitor() {}

    public static boolean isActive(Context context) {
        if (hasVpnTransport(context)) return true;
        if (hasLegacyVpn(context)) return true;
        return hasVpnInterface();
    }

    private static boolean hasVpnTransport(Context context) {
        try {
            ConnectivityManager cm =
                (ConnectivityManager) context.getApplicationContext()
                    .getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            Network[] networks = cm.getAllNetworks();
            if (networks != null) {
                for (Network network : networks) {
                    NetworkCapabilities caps = cm.getNetworkCapabilities(network);
                    if (caps != null && caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) {
                        return true;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    @SuppressWarnings("deprecation")
    private static boolean hasLegacyVpn(Context context) {
        try {
            ConnectivityManager cm =
                (ConnectivityManager) context.getApplicationContext()
                    .getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            NetworkInfo info = cm.getNetworkInfo(ConnectivityManager.TYPE_VPN);
            return info != null && info.isConnectedOrConnecting();
        } catch (Exception ignored) {
            return false;
        }
    }

    private static boolean hasVpnInterface() {
        try {
            for (NetworkInterface nif : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (nif == null || !nif.isUp() || nif.isLoopback()) continue;
                String name = nif.getName().toLowerCase(Locale.US);
                if (name.startsWith("tun")
                    || name.startsWith("ppp")
                    || name.startsWith("pptp")
                    || name.startsWith("wg")
                    || name.startsWith("tap")
                    || name.startsWith("ipsec")
                    || name.startsWith("utun")
                    || name.contains("vpn")) {
                    return true;
                }
            }
        } catch (Exception ignored) {
        }
        return false;
    }
}
