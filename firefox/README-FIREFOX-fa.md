# Galex2x for Firefox — 0.4.3

این بسته نسخهٔ سازگارشدهٔ Galex2x برای Firefox است.

## نصب موقت برای آزمایش

1. فایل ZIP را Extract کنید.
2. در Firefox آدرس `about:debugging#/runtime/this-firefox` را باز کنید.
3. روی **Load Temporary Add-on…** بزنید.
4. فایل `manifest.json` داخل پوشهٔ استخراج‌شدهٔ `Galex2x-Firefox-0.4.3` را انتخاب کنید.
5. آیکون Galex2x را از نوار ابزار اجرا کنید.

> نصب موقت با بستن کامل Firefox حذف می‌شود. برای انتشار عمومی یا نصب دائمی در نسخهٔ عادی Firefox، افزونه باید در AMO ارسال و توسط Mozilla امضا شود.

## نکته‌ها

- قابلیت‌ها، فایل‌های رابط کاربری، پردازش ضبط‌ها، PDF/FFmpeg و قانون حذف Content-Disposition از نسخهٔ اصلی حفظ شده‌اند.
- Manifest برای Firefox از MV3 event page (`background.scripts`) استفاده می‌کند.
- این بسته روی Firefox واقعی اجرا و از نظر API/ساختار استاتیک بررسی شده، اما در این محیط امکان اجرای خود مرورگر و آزمایش یک ضبط واقعی Adobe Connect وجود نداشت.
