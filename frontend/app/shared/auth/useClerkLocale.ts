import { useClerk } from '@clerk/nuxt/composables'
import { updateClerkOptions } from '@clerk/vue'
import { enUS } from '@clerk/localizations/en-US'
import { ukUA } from '@clerk/localizations/uk-UA'
import { watch, type Ref } from 'vue'
import type { Locale } from '../i18n/useLocale'

// The official locale leaves newer authentication strings untranslated. Keep
// these embedded auth/account entry points Ukrainian without changing the SDK
// resource or replacing its existing translations and interpolation markers.
const ukrainian: typeof ukUA = {
  ...ukUA,
  formButtonPrimary__verify: 'Підтвердити',
  formFieldError__verificationLinkExpired: 'Термін дії посилання для підтвердження минув. Запросіть нове посилання.',
  formFieldInputPlaceholder__backupCode: 'Введіть код відновлення',
  formFieldInputPlaceholder__confirmDeletionUserAccount: 'Видалити обліковий запис',
  formFieldInputPlaceholder__emailAddress: 'Введіть електронну адресу',
  formFieldInputPlaceholder__emailAddress_username: 'Введіть електронну адресу або ім’я користувача',
  formFieldInputPlaceholder__firstName: 'Ім’я',
  formFieldInputPlaceholder__lastName: 'Прізвище',
  formFieldInputPlaceholder__password: 'Введіть пароль',
  formFieldInputPlaceholder__phoneNumber: 'Введіть номер телефону',
  formFieldInputPlaceholder__signUpPassword: 'Створіть пароль',
  formFieldInputPlaceholder__username: 'Введіть ім’я користувача',
  formFieldInput__emailAddress_format: 'Приклад адреси: name@example.com',
  formFieldLabel__passkeyName: 'Назва ключа доступу',
  footerActionLink__alternativePhoneCodeProvider: 'Надіслати код через SMS',
  identityPreviewEditButton__emailAddress: 'Змінити електронну адресу',
  identityPreviewEditButton__identifier: 'Змінити ідентифікатор',
  identityPreviewEditButton__phoneNumber: 'Змінити номер телефону',
  maintenanceMode: 'Тривають технічні роботи. Зазвичай це займає лише кілька хвилин.',
  signIn: {
    ...ukUA.signIn,
    accountSwitcher: {
      action__addAccount: 'Додати обліковий запис',
      action__signOutAll: 'Вийти з усіх облікових записів',
      subtitle: 'Виберіть обліковий запис, з яким хочете продовжити.',
      title: 'Виберіть обліковий запис',
    },
    alternativeMethods: {
      ...ukUA.signIn?.alternativeMethods,
      actionText: 'Не маєте доступу до жодного з цих способів?',
      blockButton__passkey: 'Увійти за допомогою ключа доступу',
      subtitle: 'Виникли труднощі? Скористайтеся іншим способом входу.',
    },
    alternativePhoneCodeProvider: {
      formTitle: 'Код підтвердження',
      resendButton: 'Не отримали код? Надіслати ще раз',
      subtitle: 'щоб продовжити до {{applicationName}}',
      title: 'Перевірте {{provider}}',
    },
    emailLink: {
      ...ukUA.signIn?.emailLink,
      clientMismatch: {
        subtitle: 'Відкрийте посилання на тому самому пристрої та в тому самому браузері, де ви почали вхід.',
        title: 'Посилання не підходить для цього пристрою',
      },
      verifiedTransferable: {
        subtitle: 'Поверніться на початкову вкладку, щоб продовжити',
        title: 'Електронну адресу підтверджено',
      },
    },
    enterpriseConnections: {
      subtitle: 'Виберіть корпоративний обліковий запис, щоб продовжити.',
      title: 'Виберіть обліковий запис',
    },
    enterpriseSSO: { formButtonPrimary: 'Продовжити через SSO' },
    forgotPassword: {
      ...ukUA.signIn?.forgotPassword,
      subtitle: 'щоб скинути пароль',
      subtitle_email: 'Спочатку введіть код, надісланий на вашу електронну адресу',
      subtitle_phone: 'Спочатку введіть код, надісланий на ваш телефон',
      title: 'Скинути пароль',
    },
    passkey: {
      title: 'Скористайтеся ключем доступу',
      subtitle: 'Ключ доступу підтверджує вашу особу. Пристрій може попросити відбиток пальця, розпізнавання обличчя або код блокування екрана.',
    },
    passkeyMfa: {
      title: 'Скористайтеся ключем доступу',
      subtitle: 'Ключ доступу підтверджує вашу особу. Пристрій може попросити відбиток пальця, розпізнавання обличчя або код блокування екрана.',
    },
    passwordCompromised: { title: 'Пароль скомпрометовано' },
    passwordPwned: { title: 'Пароль скомпрометовано' },
    passwordUntrusted: { title: 'Пароль ненадійний' },
    phoneCodeMfa: {
      ...ukUA.signIn?.phoneCodeMfa,
      subtitle: 'Щоб продовжити, введіть код підтвердження, надісланий на ваш телефон',
    },
    protectCheck: {
      loading: 'Завантаження…', retryButton: 'Спробувати ще раз',
      subtitle: 'Зачекайте, поки ми перевіримо ваш запит.', title: 'Перевірка вашого запиту',
    },
    resetPassword: {
      ...ukUA.signIn?.resetPassword,
      requiredMessage: 'З міркувань безпеки потрібно скинути пароль.',
    },
    ssoBypass: {
      actionLink: 'Не можете скористатися SSO?',
      code: {
        resendButton: 'Не отримали код? Надіслати ще раз',
        subtitle: 'щоб продовжити до {{applicationName}}', title: 'Перевірте електронну пошту',
      },
      notice: 'Ваша організація вимагає єдиного входу. Продовження без нього буде зафіксовано.',
    },
    start: {
      ...ukUA.signIn?.start,
      actionLink__join_waitlist: 'Приєднатися до списку очікування',
      actionLink__use_passkey: 'Скористатися ключем доступу',
      actionText__join_waitlist: 'Хочете отримати ранній доступ?',
      alternativePhoneCodeProvider: {
        actionLink: 'Використати інший спосіб', label: 'Номер телефону {{provider}}',
        subtitle: 'Введіть номер телефону, щоб отримати код підтвердження в {{provider}}.',
        title: 'Увійти до {{applicationName}} через {{provider}}',
      },
      titleCombined: 'Продовжити до {{applicationName}}',
    },
    totpMfa: {
      ...ukUA.signIn?.totpMfa,
      subtitle: 'Щоб продовжити, введіть код підтвердження з вашого застосунку автентифікації',
    },
  },
  signUp: {
    ...ukUA.signUp,
    alternativePhoneCodeProvider: {
      resendButton: 'Не отримали код? Надіслати ще раз',
      subtitle: 'Введіть код підтвердження, надісланий у {{provider}}',
      title: 'Підтвердьте {{provider}}',
    },
    emailLink: {
      ...ukUA.signUp?.emailLink,
      clientMismatch: {
        subtitle: 'Відкрийте посилання на тому самому пристрої та в тому самому браузері, де ви почали реєстрацію.',
        title: 'Посилання не підходить для цього пристрою',
      },
    },
    enterpriseConnections: {
      subtitle: 'Виберіть корпоративний обліковий запис, щоб продовжити.',
      title: 'Виберіть обліковий запис',
    },
    legalConsent: {
      checkbox: {
        label__onlyPrivacyPolicy: 'Я погоджуюся з {{ privacyPolicyLink || link("Політикою конфіденційності") }}',
        label__onlyTermsOfService: 'Я погоджуюся з {{ termsOfServiceLink || link("Умовами користування") }}',
        label__termsOfServiceAndPrivacyPolicy: 'Я погоджуюся з {{ termsOfServiceLink || link("Умовами користування") }} та {{ privacyPolicyLink || link("Політикою конфіденційності") }}',
      },
      continue: { subtitle: 'Прочитайте й прийміть умови, щоб продовжити', title: 'Згода з умовами' },
    },
    protectCheck: {
      loading: 'Завантаження…', retryButton: 'Спробувати ще раз',
      subtitle: 'Зачекайте, поки ми перевіримо ваш запит.', title: 'Перевірка вашого запиту',
    },
    restrictedAccess: {
      actionLink: 'Увійти', actionText: 'Уже маєте обліковий запис?',
      blockButton__emailSupport: 'Написати в підтримку',
      blockButton__joinWaitlist: 'Приєднатися до списку очікування',
      subtitle: 'Реєстрацію тимчасово вимкнено. Якщо ви вважаєте, що маєте отримати доступ, зверніться в підтримку.',
      subtitleWaitlist: 'Реєстрацію тимчасово вимкнено. Приєднайтеся до списку очікування, щоб дізнатися про запуск.',
      title: 'Доступ обмежено',
    },
    start: {
      ...ukUA.signUp?.start,
      actionLink__use_email: 'Використати електронну пошту',
      actionLink__use_phone: 'Використати номер телефону',
      alternativePhoneCodeProvider: {
        actionLink: 'Використати інший спосіб', label: 'Номер телефону {{provider}}',
        subtitle: 'Введіть номер телефону, щоб отримати код підтвердження в {{provider}}.',
        title: 'Зареєструватися в {{applicationName}} через {{provider}}',
      },
    },
  },
  userProfile: {
    ...ukUA.userProfile,
    formButtonPrimary__add: 'Додати',
    formButtonPrimary__remove: 'Видалити',
    formButtonPrimary__save: 'Зберегти',
    navbar: {
      ...ukUA.userProfile?.navbar,
      account: 'Профіль', apiKeys: 'Ключі API', billing: 'Оплата',
      description: 'Керуйте даними свого облікового запису.',
      security: 'Безпека', title: 'Обліковий запис',
    },
    emailAddressPage: {
      ...ukUA.userProfile?.emailAddressPage,
      formHint: 'Підтвердьте цю електронну адресу, перш ніж додати її до облікового запису.',
      verifyTitle: 'Підтвердьте електронну адресу',
      enterpriseSSOLink: {
        formButton: 'Натисніть, щоб увійти',
        formSubtitle: 'Завершіть вхід з {{identifier}}',
      },
    },
    mfaPhoneCodePage: {
      ...ukUA.userProfile?.mfaPhoneCodePage,
      backButton: 'Використати наявний номер',
      successMessage1: 'Під час входу потрібно буде додатково вводити код підтвердження, надісланий на цей номер.',
      successMessage2: 'Збережіть ці коди відновлення в безпечному місці. Вони допоможуть увійти, якщо ви втратите доступ до пристрою автентифікації.',
      successTitle: 'Підтвердження через SMS увімкнено',
    },
    passkeyScreen: {
      ...ukUA.userProfile?.passkeyScreen,
      removeResource: {
        messageLine1: 'Ключ {{name}} буде видалено з цього облікового запису.',
        title: 'Видалити ключ доступу',
      },
      subtitle__rename: 'Змініть назву ключа доступу, щоб його було легше знайти.',
      title__rename: 'Перейменувати ключ доступу',
    },
    passwordPage: {
      ...ukUA.userProfile?.passwordPage,
      checkboxInfoText__signOutOfOtherSessions: 'Радимо вийти на всіх інших пристроях, де міг використовуватися попередній пароль.',
      readonly: 'Пароль не можна змінити, оскільки вхід доступний лише через корпоративне підключення.',
    },
    phoneNumberPage: {
      ...ukUA.userProfile?.phoneNumberPage,
      verifySubtitle: 'Введіть код підтвердження, надісланий на {{identifier}}',
      verifyTitle: 'Підтвердьте номер телефону',
    },
    profilePage: {
      ...ukUA.userProfile?.profilePage,
      readonly: 'Дані профілю надано корпоративним підключенням. Їх не можна змінити.',
    },
    start: {
      ...ukUA.userProfile?.start,
      connectedAccountsSection: {
        ...ukUA.userProfile?.start?.connectedAccountsSection,
        subtitle__disconnected: 'Цей обліковий запис від’єднано.',
        subtitle__reauthorize: 'Потрібні дозволи змінилися, тому деякі функції можуть бути недоступні. Надайте застосунку доступ повторно.',
      },
      enterpriseAccountsSection: { ...ukUA.userProfile?.start?.enterpriseAccountsSection, title: 'Корпоративні облікові записи' },
      passkeysSection: {
        ...ukUA.userProfile?.start?.passkeysSection,
        menuAction__destructive: 'Видалити', menuAction__rename: 'Перейменувати',
        primaryButton: 'Додати ключ доступу', title: 'Ключі доступу',
      },
      profileSection: { ...ukUA.userProfile?.start?.profileSection, primaryButton: 'Оновити профіль' },
      web3WalletsSection: { ...ukUA.userProfile?.start?.web3WalletsSection, detailsAction__nonPrimary: 'Зробити основним' },
    },
  },
  unstable__errors: {
    ...ukUA.unstable__errors,
    action_blocked: 'Не вдалося виконати дію. Спробуйте пізніше або зверніться в підтримку.',
    captcha_unavailable: 'Не вдалося пройти перевірку на бота. Оновіть сторінку й спробуйте ще раз або зверніться в підтримку.',
    external_account_not_found: 'Обліковий запис не знайдено. Зареєструйтеся або спробуйте увійти в інший обліковий запис.',
    form_new_password_matches_current: 'Новий пароль має відрізнятися від поточного.',
    form_password_length_too_short: 'Пароль закороткий. Він має містити щонайменше 8 символів.',
    form_password_matches_identifier: 'Пароль не може збігатися з електронною адресою, номером телефону або ім’ям користувача. Виберіть інший пароль.',
    form_password_pwned__sign_in: 'Цей пароль було виявлено у витоку даних. Скиньте пароль, щоб продовжити.',
    form_password_untrusted__sign_in: 'Ваш пароль міг бути скомпрометований. Скористайтеся іншим способом входу. Після входу потрібно буде скинути пароль.',
    form_username_invalid_length: 'Ім’я користувача має містити від {{min_length}} до {{max_length}} символів.',
    oauth_access_denied: 'Ви не надали доступ до свого облікового запису.',
    passkey_already_exists: 'На цьому пристрої вже зареєстровано ключ доступу.',
    passkey_not_supported: 'Цей пристрій не підтримує ключі доступу.',
    passkey_pa_not_supported: 'Для реєстрації потрібен вбудований автентифікатор, який цей пристрій не підтримує.',
    passkey_registration_cancelled: 'Реєстрацію ключа доступу скасовано або час очікування минув.',
    passkey_retrieval_cancelled: 'Перевірку ключа доступу скасовано або час очікування минув.',
    protect_check_execution_failed: 'Перевірку не завершено. Спробуйте ще раз.',
    protect_check_invalid_script: 'Не вдалося завантажити перевірку. Якщо проблема повторюється, зверніться в підтримку.',
    protect_check_invalid_sdk_url: 'Не вдалося почати перевірку. Зверніться в підтримку.',
    protect_check_required: 'Для входу потрібна додаткова перевірка, недоступна тут. Спробуйте ще раз або виберіть інший спосіб входу.',
    protect_check_script_load_failed: 'Не вдалося завантажити перевірку. Перевірте підключення та налаштування браузера, спробуйте ще раз або зверніться в підтримку.',
    protect_check_timed_out: 'Час перевірки минув. Спробуйте ще раз.',
    protect_check_unsupported_environment: 'Перевірка недоступна в цьому середовищі. Продовжте у звичайному браузері або зверніться в підтримку.',
    signup_rate_limit_exceeded: 'Забагато запитів. Спробуйте трохи пізніше.',
    something_went_wrong: 'Щось пішло не так. Спробуйте ще раз.',
    ticket_expired_code: 'Термін дії посилання минув. Почніть знову або запросіть нове посилання.',
    ticket_invalid_code: 'Посилання недійсне або вже використане. Почніть знову або запросіть нове посилання.',
    too_many_requests: 'Забагато запитів. Спробуйте трохи пізніше.',
    too_many_unverified_identifications: 'На обліковому записі забагато незавершених перевірок. Видаліть непотрібну непідтверджену адресу, номер телефону чи гаманець або зачекайте кілька хвилин і спробуйте ще раз.',
    web3_missing_identifier: 'Розширення гаманця Web3 не знайдено. Встановіть його, щоб продовжити.',
  },
  userButton: {
    ...ukUA.userButton,
    action__closeUserMenu: 'Закрити меню облікового запису',
    action__openUserMenu: 'Відкрити меню облікового запису',
  },
}

/** Call once from the app's setup, only when the Clerk plugin is configured. */
export function useClerkLocale(locale: Readonly<Ref<Locale>>) {
  const clerk = useClerk()
  watch([clerk, locale], ([instance, language]) => {
    // The Nuxt plugin exposes the instance after load; on SSR it is undefined.
    // Use only the public partial update API so auth and appearance stay intact.
    if (!instance?.loaded) return
    updateClerkOptions({ localization: language === 'uk' ? ukrainian : enUS })
  }, { immediate: true, flush: 'sync' })
}
