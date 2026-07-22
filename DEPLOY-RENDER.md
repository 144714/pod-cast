# פריסת פוד קאס ל-Render (חינמי)

## 1. העלה ל-GitHub

```powershell
cd pod-cast
git init
git add .
git commit -m "Initial pod-cast deploy"
git branch -M main
git remote add origin https://github.com/YOUR_USER/pod-cast.git
git push -u origin main
```

(צור repo חדש בשם `pod-cast` ב-GitHub לפני ה-push)

## 2. Render.com

1. היכנס ל-[render.com](https://render.com) והתחבר עם GitHub
2. **New +** → **Blueprint**
3. בחר את repo `pod-cast`
4. Render יזהה את `render.yaml` – לחץ **Apply**

## 3. סיסמת ניהול

ב-Dashboard → **pod-cast** → **Environment**:

| Key | Value |
|-----|--------|
| `ADMIN_PASSWORD` | סיסמה חזקה שלך |

שמור – השרת יעלה מחדש.

## 4. הקישור

אחרי 2–3 דקות:

- **אפליקציה:** `https://pod-cast.onrender.com`
- **ניהול:** `https://pod-cast.onrender.com/admin.html`

---

## חשוב (תוכנית חינמית)

| נושא | הסבר |
|------|------|
| **שינה** | אחרי ~15 דקות ללא גולשים השרת נרדם; כניסה ראשונה לוקחת ~30–60 שניות |
| **קבצים** | פרקים, תמונות ובקשות נשמרים בזמן ריצה; deploy חדש מאפס נתונים שהועלו |
| **HTTPS** | אוטומטי |

לשמירת קבצים קבועה between deploys – שדרג ל-Render עם Persistent Disk.
