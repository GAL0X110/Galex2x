// Galex2x UI strings. This file is a classic script (not a module) so the
// saved language can be applied to the static markup before the player module
// starts, avoiding a flash of untranslated text.
(function () {
  const KEY = 'galex-lang';
  const API = globalThis.browser || globalThis.chrome;

  const M = {
    fa: {
      'brand.tag': 'پخش کلاس ضبط‌شده',
      'conn.idle': 'آماده',
      'conn.loading': 'در حال آماده‌سازی',
      'conn.error': 'نیاز به بررسی',
      'conn.ready': 'آمادهٔ پخش',
      'conn.playing': 'در حال پخش',
      'nav.newClass': 'کلاس دیگر',
      'aria.theme': 'تغییر پوسته',
      'aria.settings': 'تنظیمات',
      'aria.close': 'بستن',
      'aria.fullscreen': 'تمام‌صفحه',
      'aria.timeline': 'نوار زمانی',
      'aria.volume': 'بلندی صدا',
      'aria.back': (n) => n + ' ثانیه عقب',
      'aria.forward': (n) => n + ' ثانیه جلو',
      'aria.play': 'پخش',
      'aria.pause': 'توقف',
      'theme.dark': 'تیره',
      'theme.light': 'روشن',

      'hero.eyebrow': 'پلیر کلاس‌های ضبط‌شده',
      'hero.pre': 'کلاس رو',
      'hero.grad': 'با سرعت خودت',
      'hero.post': 'ببین',
      'hero.lede':
        'لینک ضبط Adobe Connect رو بده؛ صدا، اسلایدها و نوشته‌های وایت‌بورد استاد همگام پخش می‌شن و استراحت‌های کلاس خودکار رد می‌شن.',
      'chip.speed': 'تا ۳ برابر',
      'chip.trim': 'حذف خودکار استراحت',
      'chip.slides': 'اسلاید همگام',
      'chip.offline': 'ذخیرهٔ آفلاین',
      'steps.label': 'مراحل استفاده',
      'step.n1': '۱',
      'step.n2': '۲',
      'step.n3': '۳',
      'step1.title': 'لینک یا فایل رو بده',
      'step1.desc': 'لینک ضبط Adobe Connect یا فایل ZIP و Galex.',
      'step2.title': 'اسلایدها آماده می‌شن',
      'step2.desc': 'صدا، اسلاید و نوشته‌های وایت‌بورد همگام می‌شن.',
      'step3.title': 'با سرعت خودت ببین',
      'step3.desc': 'از ۱٫۲۵ تا ۳ برابر، با حذف خودکار استراحت‌ها.',

      'import.title': 'شروع پخش',
      'import.step': 'لینک یا فایل ضبط',
      'url.placeholder': 'https://connect.example.org/recording/',
      'url.aria': 'لینک کلاس ضبط‌شده',
      'go.label': 'پخش کلاس',
      'light.label': 'حالت کم‌مصرف',
      'light.sub': 'صدا و اسلاید، بدون اشتراک صفحه',
      'import.file': 'انتخاب فایل ZIP یا Galex',
      'import.hint':
        'لینک ضبط یا فایل ZIP مستقیم · فایل آفلاین Galex2x · یا فایل ZIP رو بکش و همین‌جا رها کن',

      'meta.default': 'کلاس ضبط‌شده',
      'meta.share': 'اشتراک صفحه',
      'meta.sharing': 'اشتراک صفحهٔ استاد',
      'meta.slide': (doc, n) => doc + ' · اسلاید ' + n,
      'meta.originalTime': (time) => 'زمان اصلی کلاس: ' + time,
      'speed.label': 'سرعت پخش',
      'speed.aria': (sp) => 'سرعت ' + sp + ' برابر',
      'trim.label': 'حذف استراحت‌ها',
      'notes.title': 'یادداشت‌ها',
      'notes.minimize': 'کوچک کردن پنل یادداشت‌ها',
      'notes.restore': 'باز کردن پنل یادداشت‌ها',
      'notes.open': 'یادداشت‌ها',
      'notes.fontSize': 'اندازهٔ قلم',
      'notes.bullets': 'فهرست نشانه‌دار',
      'notes.editor': 'ویرایشگر یادداشت‌ها',
      'notes.placeholder': 'یادداشتت رو اینجا بنویس…',
      'save.label': 'ذخیرهٔ آفلاین',
      'save.cancel': 'لغو دانلود',

      'play.play': 'پخش',
      'play.pause': 'توقف',
      'play.title.play': 'پخش (Space)',
      'play.title.pause': 'توقف (Space)',
      'volume.mute': 'قطع صدا',
      'volume.unmute': 'وصل صدا',

      'msg.preparing': 'در حال آماده‌سازی…',
      'msg.chunkFailed': 'دریافت این بخش ناموفق بود. برای تلاش دوباره پخش رو بزن.',
      'msg.opening': 'در حال باز کردن لینک کلاس…',
      'msg.checkingLight': 'در حال بررسی حجم صدا و اسلایدها…',
      'msg.lightProgress': (r, t) => 'حالت کم‌مصرف · ' + r + ' از ' + t + ' مگابایت',
      'msg.preparingStream': 'در حال آماده‌سازی شروع پخش…',
      'msg.preparingClass': 'در حال آماده‌سازی کلاس…',
      'msg.fetchProgress': (g, t) => 'در حال گرفتن کلاس از سرور دانشگاه… ' + g + ' از ' + t + ' مگ',
      'prep.ready': (r, n) => 'آماده‌شده: ' + r + ' از ' + n + ' بخش',
      'unit.percent': (n) => n + '٪',

      'deck.failed': 'نمایش اسلاید ممکن نشد.',
      'deck.retrying': 'در حال تلاش دوباره برای نمایش ارائه…',
      'deck.loading': 'در حال بارگذاری ارائه…',
      'deck.card': (doc, n, status) => doc + ' — اسلاید ' + n + ' | ' + status,
      'deck.noSlide': (doc, n) => doc + ' — اسلاید ' + n,
      'deck.noImage': (title) => title + ' — تصویر ارائه در دسترس نیست',
      'btn.retry': 'تلاش دوباره',
      'btn.retryScreenshot': 'تلاش دوباره با اجازهٔ اسکرین‌شات',
      'btn.done': 'انجام شد ✓',
      'pdf.loading': (n) => 'در حال بارگذاری صفحهٔ ' + n + '…',
      'pdf.pageMissing': (n) => 'صفحهٔ ' + n + ' در این PDF وجود نداره.',
      'pdf.unavailable': 'فایل PDF در دسترس نیست. فایل اصلی رو انتخاب کن.',

      'save.preparing': 'در حال آماده‌سازی فایل آفلاین…',
      'save.part': (i, n) => 'دریافت فایل آفلاین · بخش ' + i + ' از ' + n,
      'save.downloading': 'در حال دانلود فایل آفلاین…',
      'save.slides': (doc, c, n) => 'ذخیرهٔ اسلایدهای ' + doc + ' · ' + c + ' از ' + n,
      'save.partial': 'فایل آماده شد، اما بعضی اسلایدها در دسترس نبودن.',
      'save.done': 'برای پخش آفلاین، فایل .galex رو از صفحهٔ اول افزونه باز کن.',
      'save.cancelled': 'دانلود لغو شد.',
      'save.failed': (m) => 'ساخت فایل آفلاین ناموفق بود. ' + m,
      'save.sizeAbout': (mb) => 'حدود ' + mb + ' مگابایت',
      'save.sizeExact': (mb) => mb + ' مگابایت',
      'save.sizeUnder': 'کمتر از ۰٫۱ مگابایت',

      'err.downloadStatus': (s) => 'دانلود کلاس ناموفق بود (' + s + ')',
      'err.login':
        'این ضبط به ورود نیاز داره. اول توی همین مرورگر وارد سامانه شو و دوباره امتحان کن.',
      'err.serverPage': 'سرور به‌جای فایل ضبط، صفحهٔ وب فرستاد. لینک و دسترسی به کلاس رو بررسی کن',
      'err.http': 'لینک کلاس باید با http یا https شروع بشه',
      'err.permission': 'برای دانلود کلاس، دسترسی به همین سایت رو بده',
      'err.noAudio': 'صدایی توی این ضبط پیدا نشد؛ مطمئنی لینک کلاس ضبط‌شده‌ست؟',
      'err.firstLink': 'اول لینک کلاس رو بچسبون',
      'err.failedWith': (m) => 'نشد: ' + m,
      'err.network': 'اتصال به سرور برقرار نشد. اینترنت یا لینک کلاس رو بررسی کن.',
      'err.fileType': 'فایل باید ZIP یا Galex باشه.',
      'err.slideLink': 'لینک اسلاید پیدا نشد',
      'err.slideTimeout': 'زمان آماده‌سازی اسلاید تموم شد',
      'err.unsupportedFile': 'این فایل پشتیبانی نمی‌شه؛ ZIP یا Galex انتخاب کن.',

      'note.archive': 'پخش مرحله‌ای فعاله. برای ذخیرهٔ کامل کلاس، دانلود آفلاین رو بزن.',
      'note.light': 'حالت کم‌مصرف فعاله. تصویر اشتراک صفحه پخش نمی‌شه.',
      'note.screenshare':
        'این کلاس اشتراک صفحهٔ نمایش داره؛ صفحهٔ استاد هم همگام با صدا نشون داده می‌شه.',
      'note.captureFailed': (why) =>
        ' اسلایدها گرفته نشدن' +
        (why ? ' (' + why + ')' : '') +
        '؛ به‌جاش اسم اسلاید نشون داده می‌شه.',
      'note.audioError':
        'پخش این بخش با مشکل روبه‌رو شد. یک بار دیگر پخش رو بزن یا چند ثانیه جلو/عقب کن.',
      'toast.unsupportedFile': 'این فایل پشتیبانی نمی‌شه؛ ZIP یا Galex انتخاب کن.',

      'foot.text': 'Galex2x · کلاس ضبط‌شدهٔ Adobe Connect با سرعت دلخواه',
      'foot.play': 'پخش/توقف',
      'foot.jump': (n) => 'پرش ' + n + ' ثانیه‌ای',
      'drop.title': 'فایل ضبط رو همین‌جا رها کن',
      'drop.sub': 'ZIP یا فایل آفلاین Galex2x',

      'settings.title': 'تنظیمات',
      'set.appearance': 'ظاهر',
      'set.language': 'زبان',
      'set.playback': 'پخش',
      'skip.label': 'مدت پرش (ثانیه)',
      'set.shortcuts': 'کلیدهای میان‌بر',
      'set.about': 'درباره',
      'shortcut.play': 'پخش / توقف',
      'shortcut.jump': (n) => 'پرش ' + n + ' ثانیه‌ای',
      'shortcut.esc': 'بستن پنجرهٔ تنظیمات',
      'about.version': (v) => 'نسخهٔ ' + v,
      'about.text':
        'صدا، اسلاید و وایت‌بورد استاد، همگام با کلاس ضبط‌شده؛ بدون سرور و کاملاً روی همین مرورگر.',

      'err.deckNotReady': 'ارائه آماده نشد',
      'err.slideImage': 'تصویر اسلاید آماده نشد',
      'log.shot': (m) => 'ساخت تصویر: ' + m,
      'log.noOutline': 'فهرست اسلایدها توی صفحهٔ ارائه پیدا نشد',
      'log.screenshot': (m) => 'اسکرین‌شات: ' + m,
      'save.interrupted': 'دانلود متوقف شد.',
      'save.stages': 'در حال ذخیرهٔ مراحل اسلایدها…',
      'presenter.prep': 'Galex2x: در حال آماده‌سازی اسلایدهای {label}… این تب رو نبند',
      'presenter.slide': 'Galex2x: اسلاید {i} از {n} ({label})… این تب رو نبند',
      'presenter.done': 'Galex2x: اسلایدها آماده شدن ✓',
    },

    en: {
      'brand.tag': 'Recorded class player',
      'conn.idle': 'Ready',
      'conn.loading': 'Preparing',
      'conn.error': 'Needs attention',
      'conn.ready': 'Ready to play',
      'conn.playing': 'Playing',
      'nav.newClass': 'Another class',
      'aria.theme': 'Change theme',
      'aria.settings': 'Settings',
      'aria.close': 'Close',
      'aria.fullscreen': 'Fullscreen',
      'aria.timeline': 'Timeline',
      'aria.volume': 'Volume',
      'aria.back': (n) => 'Back ' + n + ' seconds',
      'aria.forward': (n) => 'Forward ' + n + ' seconds',
      'aria.play': 'Play',
      'aria.pause': 'Pause',
      'theme.dark': 'Dark',
      'theme.light': 'Light',

      'hero.eyebrow': 'Recorded class player',
      'hero.pre': 'Watch your class',
      'hero.grad': 'at your own speed',
      'hero.post': '',
      'hero.lede':
        "Paste an Adobe Connect recording link; audio, slides and the instructor's whiteboard notes play in sync, and class breaks are skipped automatically.",
      'chip.speed': 'Up to 3×',
      'chip.trim': 'Auto-skip breaks',
      'chip.slides': 'Synced slides',
      'chip.offline': 'Offline save',
      'steps.label': 'How it works',
      'step.n1': '1',
      'step.n2': '2',
      'step.n3': '3',
      'step1.title': 'Provide a link or file',
      'step1.desc': 'An Adobe Connect recording link, or a ZIP / Galex file.',
      'step2.title': 'Slides get ready',
      'step2.desc': 'Audio, slides and whiteboard notes are synchronized.',
      'step3.title': 'Watch at your speed',
      'step3.desc': 'From 1.25× to 3×, with automatic break skipping.',

      'import.title': 'Start playback',
      'import.step': 'Recording link or file',
      'url.placeholder': 'https://connect.example.org/recording/',
      'url.aria': 'Recorded class link',
      'go.label': 'Play class',
      'light.label': 'Low-data mode',
      'light.sub': 'Audio and slides, no screen share',
      'import.file': 'Choose a ZIP or Galex file',
      'import.hint':
        'Recording link or direct ZIP · Galex2x offline file · or drag and drop a ZIP here',

      'meta.default': 'Recorded class',
      'meta.share': 'Screen share',
      'meta.sharing': "Instructor's screen share",
      'meta.slide': (doc, n) => doc + ' · Slide ' + n,
      'meta.originalTime': (time) => 'Original class time: ' + time,
      'speed.label': 'Playback speed',
      'speed.aria': (sp) => 'Speed ' + sp + '×',
      'trim.label': 'Skip breaks',
      'notes.title': 'Notes',
      'notes.minimize': 'Minimize notes panel',
      'notes.restore': 'Expand notes panel',
      'notes.open': 'Notes',
      'notes.fontSize': 'Font size',
      'notes.bullets': 'Bulleted list',
      'notes.editor': 'Notes editor',
      'notes.placeholder': 'Write your notes here…',
      'save.label': 'Save offline',
      'save.cancel': 'Cancel download',

      'play.play': 'Play',
      'play.pause': 'Pause',
      'play.title.play': 'Play (Space)',
      'play.title.pause': 'Pause (Space)',
      'volume.mute': 'Mute',
      'volume.unmute': 'Unmute',

      'msg.preparing': 'Preparing…',
      'msg.chunkFailed': 'Fetching this part failed. Press play to try again.',
      'msg.opening': 'Opening the class link…',
      'msg.checkingLight': 'Checking audio and slide sizes…',
      'msg.lightProgress': (r, t) => 'Low-data mode · ' + r + ' of ' + t + ' MB',
      'msg.preparingStream': 'Preparing playback…',
      'msg.preparingClass': 'Preparing the class…',
      'msg.fetchProgress': (g, t) =>
        'Downloading the class from the university server… ' + g + ' of ' + t + ' MB',
      'prep.ready': (r, n) => 'Prepared: ' + r + ' of ' + n + ' parts',
      'unit.percent': (n) => n + '%',

      'deck.failed': 'Could not display the slide.',
      'deck.retrying': 'Retrying the presentation…',
      'deck.loading': 'Loading the presentation…',
      'deck.card': (doc, n, status) => doc + ' — Slide ' + n + ' | ' + status,
      'deck.noSlide': (doc, n) => doc + ' — Slide ' + n,
      'deck.noImage': (title) => title + ' — presentation image unavailable',
      'btn.retry': 'Retry',
      'btn.retryScreenshot': 'Retry with screenshot permission',
      'btn.done': 'Done ✓',
      'pdf.loading': (n) => 'Loading page ' + n + '…',
      'pdf.pageMissing': (n) => 'Page ' + n + ' does not exist in this PDF.',
      'pdf.unavailable': 'The PDF file is not available. Choose the original file.',

      'save.preparing': 'Preparing the offline file…',
      'save.part': (i, n) => 'Downloading offline file · part ' + i + ' of ' + n,
      'save.downloading': 'Downloading the offline file…',
      'save.slides': (doc, c, n) => 'Saving slides for ' + doc + ' · ' + c + ' of ' + n,
      'save.partial': 'The file is ready, but some slides were unavailable.',
      'save.done': "To play offline, open the .galex file from the extension's start page.",
      'save.cancelled': 'Download cancelled.',
      'save.failed': (m) => 'Could not build the offline file. ' + m,
      'save.sizeAbout': (mb) => 'about ' + mb + ' MB',
      'save.sizeExact': (mb) => mb + ' MB',
      'save.sizeUnder': 'less than 0.1 MB',

      'err.downloadStatus': (s) => 'Class download failed (' + s + ')',
      'err.login':
        'This recording requires sign-in. Sign in to the system in this browser first, then try again.',
      'err.serverPage':
        'The server sent a web page instead of the recording. Check the link and your access to the class.',
      'err.http': 'The class link must start with http or https.',
      'err.permission': 'Allow access to this site to download the class.',
      'err.noAudio':
        'No audio was found in this recording; are you sure the link is a recorded class?',
      'err.firstLink': 'Paste the class link first.',
      'err.failedWith': (m) => 'Failed: ' + m,
      'err.network': 'Could not connect to the server. Check your connection or the class link.',
      'err.fileType': 'The file must be a ZIP or Galex file.',
      'err.slideLink': 'Slide link not found.',
      'err.slideTimeout': 'Timed out while preparing the slides.',
      'err.unsupportedFile': 'This file type is not supported; choose a ZIP or Galex file.',

      'note.archive': 'Staged playback is active. Use Save offline to store the full class.',
      'note.light': 'Low-data mode is active. Screen share video is not played.',
      'note.screenshare':
        "This class includes screen sharing; the instructor's screen is shown in sync with the audio.",
      'note.captureFailed': (why) =>
        'Slides could not be captured' +
        (why ? ' (' + why + ')' : '') +
        '; the slide name is shown instead.',
      'note.audioError':
        'Playback of this part failed. Press play again or jump a few seconds forward/back.',
      'toast.unsupportedFile': 'This file type is not supported; choose a ZIP or Galex file.',

      'foot.text': 'Galex2x · Adobe Connect recordings at your own speed',
      'foot.play': 'Play/Pause',
      'foot.jump': (n) => n + '-second jump',
      'drop.title': 'Drop the recording here',
      'drop.sub': 'ZIP or Galex2x offline file',

      'settings.title': 'Settings',
      'set.appearance': 'Appearance',
      'set.language': 'Language',
      'set.playback': 'Playback',
      'skip.label': 'Skip interval (seconds)',
      'set.shortcuts': 'Keyboard shortcuts',
      'set.about': 'About',
      'shortcut.play': 'Play / Pause',
      'shortcut.jump': (n) => n + '-second jump',
      'shortcut.esc': 'Close the settings window',
      'about.version': (v) => 'Version ' + v,
      'about.text':
        "Audio, slides and the instructor's whiteboard, synced with the recording — no server, entirely in your browser.",

      'err.deckNotReady': 'The presentation is not ready.',
      'err.slideImage': 'The slide image could not be prepared.',
      'log.shot': (m) => 'Image capture: ' + m,
      'log.noOutline': 'The slide list was not found on the presentation page.',
      'log.screenshot': (m) => 'Screenshot: ' + m,
      'save.interrupted': 'The download was interrupted.',
      'save.stages': 'Saving slide stages…',
      'presenter.prep': 'Galex2x: preparing {label} slides… do not close this tab',
      'presenter.slide': 'Galex2x: slide {i} of {n} ({label})… do not close this tab',
      'presenter.done': 'Galex2x: slides are ready ✓',
    },
  };

  let lang = 'fa';
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'fa' || saved === 'en') lang = saved;
  } catch (e) {
    /* storage unavailable */
  }

  function lookup(key) {
    return (M[lang] && M[lang][key]) != null ? M[lang][key] : M.fa[key];
  }

  function t(key, ...args) {
    const value = lookup(key);
    if (value == null) return key;
    return typeof value === 'function' ? value(...args) : value;
  }

  function num(n) {
    return Number(n).toLocaleString(lang === 'fa' ? 'fa-IR' : 'en-US');
  }

  function apply() {
    const root = document;
    root.documentElement.lang = lang;
    root.documentElement.dir = lang === 'fa' ? 'rtl' : 'ltr';
    root.documentElement.dataset.lang = lang;
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const value = lookup(el.dataset.i18n);
      if (typeof value === 'string') el.textContent = value;
    });
    root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
      const value = lookup(el.dataset.i18nAria);
      if (typeof value === 'string') el.setAttribute('aria-label', value);
    });
    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const value = lookup(el.dataset.i18nTitle);
      if (typeof value === 'string') el.setAttribute('title', value);
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const value = lookup(el.dataset.i18nPlaceholder);
      if (typeof value === 'string') el.setAttribute('placeholder', value);
    });
  }

  function setLang(value, persist = true) {
    if (value !== 'fa' && value !== 'en') return;
    lang = value;
    if (persist) {
      try {
        localStorage.setItem(KEY, value);
      } catch (e) {
        /* ignore */
      }
      if (API && API.storage && API.storage.local) {
        try {
          API.storage.local.set({ lang: value }).catch(() => {});
        } catch (e) {
          /* ignore */
        }
      }
    }
    apply();
  }

  window.GalexI18n = {
    t,
    num,
    apply,
    setLang,
    get lang() {
      return lang;
    },
    messages: M,
  };
  apply();
})();
