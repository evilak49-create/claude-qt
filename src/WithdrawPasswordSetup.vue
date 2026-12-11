<script setup>
import { computed } from 'vue'
import MenuIcon from './MenuIcon.vue'
import { demo } from './demo-platform.js'

const { go, l, locale } = demo
const copy = {
  'zh-CN': ['立即设置', '设置完成后即可发起提现',
    ['每笔提现都需验证', '转出资金前校验支付密码'],
    ['独立于登录密码', '与账号登录密码分开管理'],
    ['可随时修改', '在安全中心验证后重新设置']],
  en: ['Set up now', 'You can request a withdrawal after setup',
    ['Verify every withdrawal', 'Confirm your payment password before funds are sent'],
    ['Separate from your login password', 'Manage your payment password independently'],
    ['Change it anytime', 'Verify your identity in Security Center to reset it']],
  hi: ['अभी सेट करें', 'सेटअप के बाद आप निकासी का अनुरोध कर सकते हैं',
    ['हर निकासी पर सत्यापन', 'राशि भेजने से पहले भुगतान पासवर्ड की पुष्टि करें'],
    ['लॉगिन पासवर्ड से अलग', 'भुगतान पासवर्ड अलग से प्रबंधित करें'],
    ['कभी भी बदलें', 'सुरक्षा केंद्र में सत्यापन करके इसे रीसेट करें']],
  es: ['Configurar ahora', 'Podrás solicitar un retiro después de configurarla',
    ['Verifica cada retiro', 'Confirma tu contraseña de pago antes de enviar fondos'],
    ['Distinta de la contraseña de acceso', 'Gestiona tu contraseña de pago por separado'],
    ['Cámbiala cuando quieras', 'Verifica tu identidad en el Centro de seguridad para restablecerla']],
  ar: ['الإعداد الآن', 'يمكنك طلب السحب بعد إكمال الإعداد',
    ['تحقّق من كل عملية سحب', 'أكّد كلمة مرور الدفع قبل إرسال الأموال'],
    ['منفصلة عن كلمة مرور تسجيل الدخول', 'أدر كلمة مرور الدفع بشكل مستقل'],
    ['غيّرها في أي وقت', 'تحقّق من هويتك في مركز الأمان لإعادة ضبطها']],
  fr: ['Configurer maintenant', 'Vous pourrez demander un retrait après la configuration',
    ['Vérifiez chaque retrait', 'Confirmez votre mot de passe de paiement avant le transfert'],
    ['Distinct du mot de passe de connexion', 'Gérez votre mot de passe de paiement séparément'],
    ['Modifiez-le à tout moment', 'Vérifiez votre identité dans le Centre de sécurité pour le réinitialiser']],
  bn: ['এখনই সেট করুন', 'সেটআপের পরে টাকা উত্তোলনের অনুরোধ করতে পারবেন',
    ['প্রতিটি উত্তোলনে যাচাই', 'টাকা পাঠানোর আগে পেমেন্ট পাসওয়ার্ড নিশ্চিত করুন'],
    ['লগইন পাসওয়ার্ড থেকে আলাদা', 'পেমেন্ট পাসওয়ার্ড আলাদাভাবে পরিচালনা করুন'],
    ['যেকোনো সময় পরিবর্তন করুন', 'রিসেট করতে নিরাপত্তা কেন্দ্রে পরিচয় যাচাই করুন']],
  pt: ['Configurar agora', 'Você poderá solicitar um saque após configurar',
    ['Verifique cada saque', 'Confirme a senha de pagamento antes de enviar os fundos'],
    ['Separada da senha de login', 'Gerencie a senha de pagamento separadamente'],
    ['Altere quando quiser', 'Confirme sua identidade na Central de Segurança para redefini-la']],
  id: ['Atur sekarang', 'Anda dapat meminta penarikan setelah pengaturan selesai',
    ['Verifikasi setiap penarikan', 'Konfirmasi kata sandi pembayaran sebelum dana dikirim'],
    ['Terpisah dari kata sandi masuk', 'Kelola kata sandi pembayaran secara terpisah'],
    ['Ubah kapan saja', 'Verifikasi identitas di Pusat Keamanan untuk mengatur ulang']],
  ur: ['ابھی سیٹ کریں', 'ترتیب مکمل ہونے کے بعد رقم نکلوانے کی درخواست دے سکتے ہیں',
    ['ہر نکاسی کی تصدیق کریں', 'رقم بھیجنے سے پہلے ادائیگی کے پاس ورڈ کی تصدیق کریں'],
    ['لاگ ان پاس ورڈ سے الگ', 'ادائیگی کے پاس ورڈ کو الگ سے منظم کریں'],
    ['کسی بھی وقت تبدیل کریں', 'دوبارہ سیٹ کرنے کے لیے سیکیورٹی سینٹر میں شناخت کی تصدیق کریں']],
}
const content = computed(() => {
  const [action, note, ...benefits] = copy[locale.value] ?? copy.en
  const icons = ['shield', 'lock', 'terms']
  return { action, note, benefits: benefits.map(([title, description], index) => ({ title, description, icon: icons[index] })) }
})
</script>

<template>
  <section class="withdraw-setup-hero" aria-labelledby="withdraw-setup-title">
    <div class="withdraw-setup-illustration" aria-hidden="true">
      <div class="withdraw-setup-shield"><MenuIcon name="shield" /></div>
    </div>
    <h2 id="withdraw-setup-title">{{ l('设置支付密码', 'Set payment password') }}</h2>
    <p>{{ l('提现前请先设置 6 位数字支付密码。', 'Set a six-digit payment password before withdrawing.') }}</p>
    <div class="withdraw-setup-pins" aria-hidden="true">
      <span v-for="pin in 6" :key="pin" :style="{ '--pin-delay': (pin - 1) * 420 + 'ms' }"></span>
    </div>
  </section>
  <ul class="withdraw-setup-benefits">
    <li v-for="benefit in content.benefits" :key="benefit.icon">
      <span class="withdraw-setup-benefit-icon"><MenuIcon :name="benefit.icon" /></span>
      <div class="withdraw-setup-benefit-copy">
        <strong>{{ benefit.title }}</strong>
        <p>{{ benefit.description }}</p>
      </div>
    </li>
  </ul>
  <div class="withdraw-footer withdraw-setup-footer">
    <a class="button button-primary full" href="#/payment-password/withdraw"
      @click.exact.prevent="go('payment-password', 'withdraw')">{{ content.action }}</a>
    <p><MenuIcon name="shield" />{{ content.note }}</p>
  </div>
</template>
