MT STOCK - How to use

A. COMPUTER (simplest)
   Put MT-STOCK.html in a permanent folder and open it with Google Chrome or Microsoft Edge.
   No internet or installation is needed. Bookmark it.
   Always use the same file, location and browser: your data is stored in that browser.

B. PHONE, or an installable app
   Phones do not reliably save data for a file opened from storage. Instead:
   1. Upload the contents of this folder (index.html, styles.css, the .js files, manifest.webmanifest
      and the icons folder) to a static host that uses HTTPS, for example GitHub Pages or Netlify.
      Only the app files are uploaded. Your stock data is never sent anywhere.
   2. Open the address once on the phone while online, wait a few seconds, then reload.
   3. Android (Chrome): menu > "Add to Home screen" / "Install app".
      iPhone (Safari): Share > "Add to Home Screen". Do this BEFORE entering data, and always
      open it from that icon (iPhone keeps the icon's data separate from the Safari tab).
   4. Check: switch on aeroplane mode and open the app.

FIRST STEPS
   1. If you already hold stock: profile icon (MT) > Backup & Settings > Qualities > Edit >
      "Starting stock". This is not counted as IN.
   2. Optional: set an administrator PIN and write down the recovery code.
   3. Add entries. Make a backup regularly and keep a copy off the device.

IMPORTANT
   - Each device and each copy (file or web address) keeps its OWN data. There is no automatic sync.
     To move data, use Export backup on one and Import backup on the other (this replaces data).
   - Clearing browser/site data, uninstalling the browser, or private mode can erase data.
     Only a backup file protects against that.
   - The PIN is a screen lock. It does not encrypt data or backup files.
   - Negative stock is checked on each day's closing balance. Future dates are not accepted.
   - Up to 3 decimal places. Totals across qualities assume all use the same unit.
   - PDF export shows only English/Latin characters; other scripts in names or remarks appear as "?".
     Excel export keeps them.

UPDATING THE APP
   Replace the app files. For the hosted version also change VERSION in sw.js (e.g. mtstock-v2).
   For the single file, replace it under the same name in the same folder. Back up first.
   After editing source files, run:  python3 build.py  to rebuild MT-STOCK.html
