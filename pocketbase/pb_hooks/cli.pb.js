/// <reference path="../../data/dev/pb_data/types.d.ts" />
// Kommandozeile für den TOTP-Login (im Container ausführen):
//
//   hw totp init [stellen]   neues Secret erzeugen (Standard 8 Stellen)
//   hw totp activate <code>  Code aus Bitwarden prüfen und aktivieren
//   hw totp status           Zustand anzeigen
//   hw totp unlock           Sperre nach Fehlversuchen aufheben
//
// Das alte Secret bleibt gültig, bis "activate" erfolgreich war.

const totpCmd = new Command({
  use: "totp",
  short: "TOTP-Login einrichten und verwalten",
});

totpCmd.addCommand(new Command({
  use: "init [stellen]",
  short: "Neues TOTP-Secret erzeugen (noch nicht aktiv)",
  run: (cmd, args) => {
    const out = (line) => cmd.println(line);
    const auth = require(`${__hooks}/lib/auth.js`);
    const totp = require(`${__hooks}/lib/totp.js`);
    const digits = args.length > 0 ? parseInt(args[0], 10) : 8;
    if (!(digits >= 6 && digits <= 8)) {
      out("Stellen müssen zwischen 6 und 8 liegen.");
      return;
    }
    const state = auth.loadState($app);
    const secret = auth.newSecret();
    state.set("pending_secret", secret);
    state.set("digits", digits);
    state.set("period", 30);
    $app.save(state);

    const uri = totp.otpauthUri({
      issuer: auth.ISSUER, account: auth.ACCOUNT, secret: secret, digits: digits, period: 30,
    });
    out("");
    out("Neues Secret erzeugt (" + digits + " Stellen, SHA-1, 30 s).");
    out("");
    out("In Bitwarden: Eintrag bearbeiten → Feld „Authenticator-Schlüssel (TOTP)“");
    out("und diese Zeile komplett einfügen:");
    out("");
    out("  " + uri);
    out("");
    out("Danach mit dem angezeigten Code aktivieren:");
    out("  hw totp activate <code>");
    out("");
    if (state.getBool("active")) {
      out("Hinweis: Der bisherige Login bleibt gültig, bis die Aktivierung klappt.");
    }
  },
}));

totpCmd.addCommand(new Command({
  use: "activate <code>",
  short: "Code prüfen und neues Secret aktivieren",
  run: (cmd, args) => {
    const out = (line) => cmd.println(line);
    const auth = require(`${__hooks}/lib/auth.js`);
    const totp = require(`${__hooks}/lib/totp.js`);
    if (args.length < 1) {
      out("Aufruf: hw totp activate <code>");
      return;
    }
    const state = auth.loadState($app);
    const pending = state.getString("pending_secret");
    if (!pending) {
      out("Kein neues Secret vorhanden. Zuerst: hw totp init");
      return;
    }
    const digits = state.getInt("digits");
    const step = totp.matchStep(totp.base32Decode(pending), args[0], auth.nowSeconds(), {
      digits: digits, period: 30, skew: 1,
    });
    if (step < 0) {
      out("Code passt nicht. Erzeugt Bitwarden wirklich " + digits + " Stellen?");
      out("Falls Bitwarden nur 6 Stellen zeigt: hw totp init 6");
      return;
    }
    state.set("secret", pending);
    state.set("pending_secret", "");
    state.set("active", true);
    state.set("last_step", step);
    state.set("failed", 0);
    state.set("locked_until", "");
    $app.save(state);
    out("TOTP-Login ist aktiv. Bitte mit dem nächsten Code anmelden.");
  },
}));

totpCmd.addCommand(new Command({
  use: "status",
  short: "Zustand des Logins anzeigen",
  run: (cmd) => {
    const out = (line) => cmd.println(line);
    const auth = require(`${__hooks}/lib/auth.js`);
    const state = auth.loadState($app);
    out("aktiv:          " + (state.getBool("active") ? "ja" : "nein"));
    out("Stellen:        " + state.getInt("digits"));
    out("neues Secret:   " + (state.getString("pending_secret") ? "wartet auf Aktivierung" : "-"));
    out("Fehlversuche:   " + state.getInt("failed"));
    const rest = auth.lockRemaining(state);
    out("gesperrt:       " + (rest > 0 ? "noch " + rest + " s" : "nein"));
  },
}));

totpCmd.addCommand(new Command({
  use: "unlock",
  short: "Sperre nach Fehlversuchen aufheben",
  run: (cmd) => {
    const out = (line) => cmd.println(line);
    const auth = require(`${__hooks}/lib/auth.js`);
    const state = auth.loadState($app);
    state.set("failed", 0);
    state.set("locked_until", "");
    $app.save(state);
    out("Sperre aufgehoben.");
  },
}));

$app.rootCmd.addCommand(totpCmd);
