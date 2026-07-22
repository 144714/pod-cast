# בניית APK – פוד קאס

האפליקציה עובדת כך:
- **APK (טלפון)** = הממשק על המכשיר
- **Render (ענן)** = השרת (פרקים, משתמשים, העלאות)

---

## שלב 1 – העלה את השרver ל-Render

בלי שרver בענן, האפליקציה בטלפון לא תוכל לטעון פרקים.

1. פרסם את `pod-cast` ל-GitHub (ראה DEPLOY-RENDER.md)
2. חבר ל-Render.com → Blueprint → repo `pod-cast`
3. הגדר `ADMIN_PASSWORD` ב-Environment
4. העתק את הקישור, למשל: `https://pod-cast.onrender.com`

---

## שלב 2 – הגדר כתובת שרver ל-APK

פתח `public/js/config.js` ושנה:

```javascript
const PRODUCTION_API = 'https://pod-cast.onrender.com';
```

(החלף בכתובת האמיתית שלך מ-Render)

---

## שלb 3 – התקן Android Studio

1. הורד [Android Studio](https://developer.android.com/studio)
2. התקן עם **Android SDK** (ברירת מחדל)
3. ודא ש-**Java JDK 17+** מותקן

---

## שלב 4 – התקן Capacitor ובנה APK

בטרמינל מתוך תיקיית `pod-cast`:

```powershell
npm install
npm run cap:init
npm run cap:sync
npm run cap:open:android
```

Android Studio ייפתח.

---

## שלב 5 – ב-Android Studio

1. המתן ל-Gradle sync (פעם ראשונה – כמה דקות)
2. **Build** → **Build Bundle(s) / APK(s)** → **Build APK(s)**
3. כשמסתיים – **locate** → הקובץ:
   ```
   android/app/build/outputs/apk/debug/app-debug.apk
   ```

4. העבר את `app-debug.apk` לטלפון והתקן  
   (אולי תצטרך לאשר "מקורות לא ידועים" בהגדרות)

---

## APK לפרסום (חתום)

ל-Google Play צריך APK/AAB חתום:

1. Android Studio → **Build** → **Generate Signed Bundle / APK**
2. צור keystore (שמור את הסיסמה!)
3. בחר **APK** או **Android App Bundle**

---

## פקודות שימושיות

| פקודה | מה עושה |
|--------|---------|
| `npm run cap:sync` | מעדכן קבצים מ-public ל-android |
| `npm run cap:open:android` | פותח Android Studio |
| `npm run cap:build:apk` | בונה APK (דורש Android SDK ב-PATH) |

---

## בעיות נפוצות

**"לא מצליח לטעון פרקים"** – ודא ש-PRODUCTION_API נכון ו-Render פועל.

**"השרver נרדם"** – ב-Render חינמי, כניסה ראשונה אחרי 15 דקות לוקחת ~30–60 שניות.

**Gradle נכשל** – פתח Android Studio ותן לו להוריד SDK חסר.
