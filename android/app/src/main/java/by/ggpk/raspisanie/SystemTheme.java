package by.ggpk.raspisanie;

import android.content.Context;
import android.content.res.Configuration;
import android.content.res.Resources;
import android.os.Build;

public final class SystemTheme {
    private SystemTheme() {}

    public static boolean isDark(Context context) {
        int night = Resources.getSystem().getConfiguration().uiMode
            & Configuration.UI_MODE_NIGHT_MASK;
        if (night == Configuration.UI_MODE_NIGHT_YES) return true;
        if (night == Configuration.UI_MODE_NIGHT_NO) return false;
        if (context != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int local = context.getResources().getConfiguration().uiMode
                & Configuration.UI_MODE_NIGHT_MASK;
            if (local == Configuration.UI_MODE_NIGHT_YES) return true;
            if (local == Configuration.UI_MODE_NIGHT_NO) return false;
        }
        return true;
    }
}
