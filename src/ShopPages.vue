<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'
import OrderNumber from './OrderNumber.vue'
import OrderNumberSearch from './OrderNumberSearch.vue'
import DialogSheet from './DialogSheet.vue'
import RentalInfoDialog from './RentalInfoDialog.vue'
import EmptyState from './EmptyState.vue'
import LoadState from './LoadState.vue'
import PageTitle from './PageTitle.vue'
import RecordPager from './RecordPager.vue'
import { rentals } from './demo-home.js'
import { demo } from './demo-platform.js'
import { api, assetUrl, live, requestIdentity, server, updateServerBalance, useRemote } from './member-api.js'
import './shop.css'

const { route, go, l, local, t, money, dateTime, locale, state, balance, clock, notify, copyText } = demo
const statusNames = {
  owned: ['已购买', 'Purchased'], rented: ['出租中', 'Renting'], rental_ended: ['出租期满', 'Rental ended'],
  awaiting_delivery: ['待交付', 'Awaiting delivery'], delivered: ['已交付', 'Delivered'], expired: ['已过期', 'Expired'],
  cancelled: ['已取消', 'Cancelled'],
}
const orderFilters = ['', 'owned', 'rented', 'delivered']
const filter = ref('')
const orderNumber = ref('')
const page = ref(1)
const busy = ref(false)
const error = ref('')
const dialog = ref(null)
const rentalNoticeOpen = ref(false)
const rentalNotice = {
  'zh-CN': '当前没有转租名额，请耐心等待',
  en: 'There are no rental slots available right now. Please wait for a slot to open.',
  hi: 'अभी किराये के लिए कोई स्लॉट उपलब्ध नहीं है। कृपया प्रतीक्षा करें।',
  es: 'Por ahora no hay cupos para alquilar. Espera a que se libere uno.',
  ar: 'لا توجد أماكن متاحة للتأجير حاليًا. يُرجى الانتظار حتى يتوفر مكان.',
  fr: 'Aucune place de location n’est disponible pour le moment. Veuillez patienter.',
  bn: 'এখন ভাড়ার কোনো স্লট খালি নেই। অনুগ্রহ করে অপেক্ষা করুন।',
  pt: 'No momento, não há vagas para aluguel. Aguarde até que uma vaga fique disponível.',
  id: 'Saat ini tidak ada slot penyewaan. Harap tunggu hingga tersedia.',
  ur: 'فی الحال کرائے کے لیے کوئی جگہ دستیاب نہیں۔ براہ کرم انتظار کریں۔',
}
const quantity = ref(1)
const identity = requestIdentity()
const maxQuantity = 100
const isOrders = computed(() => route.value.name === 'shop-orders')
const endpoint = computed(() => isOrders.value ? 'shop/orders' : 'shop/products')
const remote = useRemote(() => [endpoint.value, locale.value, filter.value, page.value, orderNumber.value].join('|'), async () => {
  const query = { language: locale.value }
  return isOrders.value
    ? api(endpoint.value, { query: { ...query, status: filter.value, page: page.value, order_no: orderNumber.value }, envelope: true })
    : api(endpoint.value, { query })
}, { pageCopy: true })
const demoProducts = computed(() => rentals.map((project, i) => ({
  id: project.id, name: local(project.name), icon_url: project.iconUrl, unit_price_cents: [4000, 7800, 11900][i], pickup_fee_cents: 2500,
  daily_cents: Math.round(project.daily * 100), days: project.days,
  description: local([
    ['标准竞技游戏账号。购买后可在 30 天内申请出租或提货。', 'A standard competitive game account. Request rental or pickup within 30 days of purchase.'],
    ['高段位游戏账号。选择出租后，按对应项目的周期结算收益。', 'A high-ranked game account. If you rent it out, earnings follow the rental project’s term.'],
    ['典藏版游戏账号。选择提货时，按账号支付提货费。', 'A collector game account. The pickup fee is charged per account.'],
  ][i]),
})))
const products = computed(() => live ? remote.data.value ?? [] : demoProducts.value)
const product = computed(() => products.value.find((item) => String(item.id) === route.value.id))
const demoItems = computed(() => state.shopItems.map((item) => {
  const rental = state.rentalRecords.find(({ id }) => id === item.rental_id)
  const status = item.status === 'owned' && Date.parse(item.action_deadline) <= clock.value ? 'expired'
    : item.status === 'rented' && rental?.status === 'ended' ? 'rental_ended' : item.status
  return { ...item, status }
}))
const items = computed(() => live ? remote.data.value?.data ?? [] : demoItems.value.filter((item) =>
  (!filter.value || item.status === filter.value) && (!orderNumber.value || [item.order_no, item.purchase_order_no].includes(orderNumber.value))))
const validQuantity = computed(() => Number.isInteger(quantity.value) && quantity.value >= 1 && quantity.value <= maxQuantity)
const cost = computed(() => dialog.value?.type === 'pickup' ? dialog.value.item.pickup_fee_cents
  : validQuantity.value && dialog.value?.item ? dialog.value.item.unit_price_cents * quantity.value : 0)
const enough = computed(() => cost.value <= balance.value)
const picture = (item) => live ? assetUrl(item.icon_url) : item.icon_url
const payPeriod = (item) => dateTime(Date.parse(item.action_deadline))

function changeQuantity(step) {
  const current = Number.isInteger(quantity.value) ? quantity.value : 1
  quantity.value = Math.min(maxQuantity, Math.max(1, current + step))
}

function show(type, item) {
  error.value = ''
  quantity.value = 1
  dialog.value = { type, item }
}

function startRental(id, canRent) {
  if (canRent === false) {
    rentalNoticeOpen.value = true
    return
  }
  go('shop-rent', String(id))
}

function searchOrders(number) {
  orderNumber.value = number
  changeFilter('')
}

function changeFilter(value) {
  filter.value = value
  page.value = 1
}

function ok() {
  clearTimeout(copyFeedbackTimer)
  error.value = ''
  dialog.value = null
}

async function pay() {
  if (busy.value || !enough.value || !dialog.value) return
  const { type, item } = dialog.value
  if (type === 'buy' && !validQuantity.value) return
  busy.value = true
  error.value = ''
  try {
    if (type === 'buy') {
      const body = { project_id: item.id, quantity: quantity.value, unit_price_cents: item.unit_price_cents, pickup_fee_cents: item.pickup_fee_cents }
      const result = live ? await api('shop/orders', { method: 'POST', body, requestId: identity.get(body) }) : demo.buyShop(item, quantity.value)
      if (live) server.balance = result.balance_cents
      dialog.value = { type: 'success', item, count: quantity.value, total: cost.value, orderNo: result.order_no, ids: result.item_ids,
        canRent: result.can_rent ?? item.can_rent ?? true }
    } else {
      if (live) {
        const result = await api(`shop/items/${item.id}/pickup`, { method: 'POST', body: {}, requestId: identity.get(['pickup', item.id]) })
        server.balance = result.balance_cents
      } else demo.pickupShop(item.id)
      dialog.value = null
      changeFilter('')
      await remote.reload()
      notify(l('已提交提货，等待交付', 'Pickup requested. Awaiting delivery.'))
    }
    identity.reset()
  } catch (failure) {
    error.value = failure.message
    if (failure.code === 'shop_quote_changed') {
      await remote.reload()
      const updated = products.value.find(({ id }) => id === item.id)
      if (updated) dialog.value.item = updated
      else dialog.value = null
    }
    if (failure.code === 'insufficient_balance' && live) server.balance = failure.details?.balance_cents ?? server.balance
  } finally { busy.value = false }
}

async function showDelivery(item) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    const delivery = live ? await api(`shop/items/${item.id}/delivery`) : { details: item.delivery_details }
    dialog.value = { type: 'delivery', delivery }
  } catch (failure) { error.value = failure.message }
  finally { busy.value = false }
}


let deliveryPoll
if (live) {
  updateServerBalance(locale.value).catch(() => {})
  onMounted(() => {
    deliveryPoll = setInterval(() => {
      if (isOrders.value && !document.hidden && !dialog.value && !busy.value && !remote.busy.value &&
          items.value.some((item) => item.status === 'awaiting_delivery')) remote.reload()
    }, 15000)
  })
  onUnmounted(() => clearInterval(deliveryPoll))
}
</script>

<template>
  <section class="page-stack shop-page">
    <PageTitle v-if="route.name === 'shop'" class="shop-header" :title="t('shop')">
      <a class="text-button shop-title-link" href="#/shop-orders" @click.exact.prevent="go('shop-orders')">{{ t('shopOrders') }}</a>
    </PageTitle>
    <PageTitle v-else-if="!isOrders" :title="l('商品详情', 'Product details')" fallback="shop" />
    <div v-else class="shop-orders-heading">
      <PageTitle :title="t('shopOrders')" fallback="shop" />
      <div class="shop-filters" role="group" :aria-label="l('购买状态', 'Purchase status')">
        <button v-for="value in orderFilters" :key="value" type="button" :aria-pressed="filter === value" @click="changeFilter(value)">{{ value ? local(statusNames[value]) : l('全部', 'All') }}</button>
      </div>
    </div>
    <OrderNumberSearch v-if="isOrders" :model-value="orderNumber" @update:model-value="searchOrders" />
    <LoadState v-if="live" :busy="remote.busy.value" :error="remote.error.value" @retry="remote.reload" />
    <p v-if="error && !dialog" class="inline-message danger" role="alert">{{ error }}</p>

    <template v-if="route.name === 'shop'">
      <div class="shop-products">
        <article v-for="item in products" :key="item.id" class="shop-product">
          <a class="shop-product-link" :href="'#/shop-product/' + item.id" @click.exact.prevent="go('shop-product', String(item.id))">
            <div class="shop-product-art"><img v-if="picture(item)" :src="picture(item)" alt="" /><AppIcon v-else name="game" /></div>
            <div class="shop-product-body">
              <h2>{{ item.name }}</h2>
              <p class="shop-subtitle">{{ l('提货费', 'Pickup fee') }} {{ money(item.pickup_fee_cents) }} / {{ l('个', 'account') }}</p>
              <p class="shop-price">{{ money(item.unit_price_cents) }} <small>USD</small></p>
            </div>
          </a>
          <button class="button button-primary shop-buy" type="button" @click="show('buy', item)">{{ l('购买', 'Buy') }}</button>
        </article>
      </div>
      <EmptyState v-if="!products.length && !remote.busy.value && !remote.error.value" :message="l('暂无可购买商品', 'No products available')" :action-label="t('home')" @action="go('home')" />
    </template>

    <template v-else-if="!isOrders">
      <template v-if="product">
        <section class="shop-product shop-detail-summary">
          <div class="shop-product-art"><img v-if="picture(product)" :src="picture(product)" alt="" /><AppIcon v-else name="game" /></div>
          <div class="shop-product-body">
            <h2>{{ product.name }}</h2>
            <p class="shop-price">{{ money(product.unit_price_cents) }} <small>USD</small></p>
            <p class="shop-subtitle">{{ l('每个账号提货费', 'Pickup fee per account') }} {{ money(product.pickup_fee_cents) }} USD</p>
          </div>
        </section>
        <section class="detail-document shop-detail-description">
          <h2>{{ l('商品描述', 'Description') }}</h2>
          <div v-if="product.description_html" class="article-rich-body" v-html="product.description_html"></div>
          <p v-else-if="product.description" class="shop-detail-text">{{ product.description }}</p>
          <p v-else class="muted">{{ l('暂无商品描述', 'No description available') }}</p>
        </section>
        <button type="button" class="button button-primary" @click="show('buy', product)">{{ l('购买', 'Buy') }}</button>
      </template>
      <EmptyState v-else-if="!remote.busy.value && !remote.error.value" :message="l('该商品已下架或不存在', 'This product is no longer available')" :action-label="l('返回商城', 'Back to shop')" @action="go('shop')" />
    </template>

    <template v-else>
      <div v-if="items.length" class="shop-orders-list">
        <article v-for="item in items" :key="item.id" class="shop-order">
          <div class="shop-order-info">
            <span class="shop-order-art"><img v-if="picture(item)" :src="picture(item)" alt="" /><AppIcon v-else name="game" /></span>
            <div class="shop-order-description">
              <div class="shop-order-title">
                <h2>{{ item.name }}</h2>
                <span class="tag shop-order-status" :data-status="item.status">{{ local(statusNames[item.status]) }}</span>
              </div>
              <p class="shop-order-meta">
                <time v-if="item.purchased_at" :datetime="item.purchased_at">{{ dateTime(Date.parse(item.purchased_at)) }}</time>
                <OrderNumber :number="item.order_no" />
              </p>
              <p class="shop-price">{{ money(item.unit_price_cents) }} <small>USD</small></p>
            </div>
          </div>
          <div v-if="item.status === 'owned'" class="shop-order-footer">
            <p class="small muted">{{ l('操作有效期至', 'Available until') }} <time :datetime="item.action_deadline">{{ payPeriod(item) }}</time></p>
            <div class="shop-actions">
              <button type="button" class="button button-secondary" @click="show('pickup', item)">{{ l('提货', 'Request pickup') }}</button>
              <button type="button" class="button button-primary shop-rent-button" @click="startRental(item.id, item.can_rent)">{{ t('rent') }}</button>
            </div>
          </div>
          <div v-else-if="item.status === 'awaiting_delivery'" class="shop-order-footer shop-order-note">
            <p>{{ l('已支付 {fee} 提货费，等待交付。', 'Pickup fee of {fee} paid. Awaiting delivery.', { fee: money(item.pickup_fee_cents) + ' USD' }) }}</p>
            <a class="text-button" href="#/support" @click.exact.prevent="go('support')">{{ l('联系客服', 'Contact support') }}</a>
          </div>
          <div v-else-if="item.status === 'delivered'" class="shop-order-footer shop-delivery-actions">
            <button class="button button-secondary" type="button" :disabled="busy" @click="showDelivery(item)">{{ l('账号信息', 'Account information') }}</button>
          </div>
          <div v-else-if="item.rental_id" class="shop-order-footer shop-order-note">
            <p>{{ item.status === 'rental_ended' ? l('本次出租已结束', 'Rental term ended') : l('账号正在出租', 'Account is renting') }}</p>
            <button class="text-button" type="button" @click="go('rental-records', String(item.rental_id))">{{ l('查看出租记录', 'View rental record') }}</button>
          </div>
        </article>
      </div>
      <EmptyState v-else-if="!remote.busy.value && !remote.error.value" :message="orderNumber ? l('未找到该订单', 'Order not found') : filter ? l('暂无此状态的购买记录', 'No purchases with this status') : l('暂无购买记录', 'No purchases yet')"
        :action-label="orderNumber || filter ? l('查看全部', 'Show all') : l('去商城看看', 'Browse the shop')" @action="orderNumber || filter ? searchOrders('') : go('shop')" />
      <RecordPager v-if="live && remote.data.value?.meta.last_page > 1" :page="page" :total-pages="remote.data.value.meta.last_page" :busy="remote.busy.value" @change="page = $event" />
    </template>


    <RentalInfoDialog v-if="rentalNoticeOpen" :title="t('rent')" @close="rentalNoticeOpen = false">
      <p class="rental-cost-copy">{{ rentalNotice[locale] ?? rentalNotice.en }}</p>
    </RentalInfoDialog>
    <DialogSheet v-else-if="dialog" :class="{ 'shop-checkout-dialog': ['buy', 'pickup', 'success'].includes(dialog.type), 'shop-success-dialog': dialog.type === 'success' }"
      :dismissible="!busy" :title="dialog.type === 'buy' ? l('确认购买', 'Confirm purchase') : dialog.type === 'pickup' ? l('确认提货', 'Confirm pickup') : dialog.type === 'success' ? l('购买成功', 'Purchase complete') : l('账号信息', 'Account information')" @close="ok">
      <template v-if="dialog.type === 'success'" #heading>
        <span class="shop-success-mark" aria-hidden="true"></span>
        {{ l('购买成功', 'Purchase complete') }}
      </template>
      <template v-if="dialog.type === 'buy' || dialog.type === 'pickup'">
        <form class="shop-sheet shop-checkout" @submit.prevent="pay">
          <div v-if="dialog.type === 'buy'" class="shop-checkout-summary">
            <div class="shop-product-art"><img v-if="picture(dialog.item)" :src="picture(dialog.item)" alt="" /><AppIcon v-else name="game" /></div>
            <div><strong>{{ dialog.item.name }}</strong><p class="shop-subtitle">{{ l('每个账号提货费', 'Pickup fee per account') }} {{ money(dialog.item.pickup_fee_cents) }} USD</p></div>
          </div>
          <div v-if="dialog.type === 'pickup'" class="shop-pickup-summary">
            <p class="shop-price shop-pickup-fee">{{ money(dialog.item.pickup_fee_cents) }} <small>USD</small></p>
            <p>{{ l('这是本账号的提货费。确认付款后进入待交付。', 'This pickup fee is for one account. After payment, your account will await delivery.') }}</p>
          </div>
          <dl class="shop-lines shop-checkout-lines">
            <div v-if="dialog.type === 'pickup'"><dt>{{ l('商品', 'Product') }}</dt><dd>{{ dialog.item.name }}</dd></div>
            <div v-if="dialog.type === 'buy'"><dt>{{ l('单价', 'Unit price') }}</dt><dd>{{ money(dialog.item.unit_price_cents) }} USD</dd></div>
            <div v-if="dialog.type === 'buy'">
              <dt><label for="shop-quantity">{{ l('数量', 'Quantity') }}</label></dt>
              <dd class="shop-stepper">
                <button type="button" :aria-label="l('减少数量', 'Decrease quantity')" :disabled="busy || !validQuantity || quantity <= 1" @click="changeQuantity(-1)">−</button>
                <input id="shop-quantity" v-model.number="quantity" type="number" inputmode="numeric" min="1" :max="maxQuantity" required :disabled="busy" />
                <button type="button" :aria-label="l('增加数量', 'Increase quantity')" :disabled="busy || quantity >= maxQuantity" @click="changeQuantity(1)">+</button>
              </dd>
            </div>
            <div v-if="dialog.type === 'buy'"><dt>{{ l('总价', 'Total') }}</dt><dd class="shop-price">{{ validQuantity ? money(cost) + ' USD' : '—' }}</dd></div>
            <div><dt>{{ t('balance') }}</dt><dd>{{ money(balance) }} USD</dd></div>
          </dl>
          <p v-if="!enough" class="inline-message danger shop-shortfall"><span>{{ l('余额不足，还差 {amount}', 'Insufficient balance. Add {amount}.', { amount: money(cost - balance) + ' USD' }) }}</span><a href="#/deposit" @click.exact.prevent="go('deposit')">{{ l('去充值', 'Deposit') }}</a></p>
          <p v-if="error" class="inline-message danger" role="alert">{{ error }}</p>
          <div class="shop-actions"><button class="button button-secondary" type="button" :disabled="busy" @click="ok">{{ l('取消', 'Cancel') }}</button><button class="button button-primary" type="submit" :disabled="busy || !enough || (dialog.type === 'buy' && !validQuantity)">{{ dialog.type === 'buy' ? l('确认购买', 'Confirm purchase') : l('确认提货', 'Confirm pickup') }}</button></div>
        </form>
      </template>
      <template v-else-if="dialog.type === 'success'">
        <p class="shop-success-copy">{{ l('已购买 {count} 个「{name}」，共 {amount}。', 'Purchased {count} × {name} for {amount}.', { count: dialog.count, name: dialog.item.name, amount: money(dialog.total) + ' USD' }) }} {{ dialog.canRent ? l('30 天内可以分别出租或提货。', 'Rent them out or request pickup within 30 days.') : l('30 天内可以申请提货。', 'Request pickup within 30 days.') }}</p>
        <p v-if="dialog.orderNo" class="shop-success-copy">{{ l('订单编号', 'Order number') }} <OrderNumber :number="dialog.orderNo" /></p>
        <div class="shop-actions">
          <button type="button" class="button button-secondary" @click="go('shop-orders')">{{ l('查看记录', 'View purchases') }}</button>
          <button type="button" class="button button-primary shop-rent-button" @click="startRental(dialog.ids[0], dialog.canRent)">{{ l('去出租', 'Rent out') }}</button>
        </div>
      </template>
      <div v-else class="shop-delivery">
        <dl v-if="dialog.delivery.email" class="shop-delivery-fields">
          <div>
            <dt>{{ l('邮箱账号', 'Email account') }}</dt>
            <dd class="shop-delivery-value">
              <bdi>{{ dialog.delivery.email }}</bdi>
              <button type="button" class="button button-secondary" :aria-label="l('复制邮箱账号', 'Copy email account')"
                @click="copyText(dialog.delivery.email, l('已复制', 'Copied'), $event)">{{ l('复制', 'Copy') }}</button>
            </dd>
          </div>
          <div>
            <dt>{{ l('应用密码', 'App password') }}</dt>
            <dd class="shop-delivery-value">
              <bdi>{{ dialog.delivery.app_password }}</bdi>
              <button type="button" class="button button-secondary" :aria-label="l('复制应用密码', 'Copy app password')"
                @click="copyText(dialog.delivery.app_password, l('已复制', 'Copied'), $event)">{{ l('复制', 'Copy') }}</button>
            </dd>
          </div>
          <div v-if="dialog.delivery.notes"><dt>{{ l('补充说明', 'Notes') }}</dt><dd>{{ dialog.delivery.notes }}</dd></div>
        </dl>
        <div v-else class="content-copy">{{ dialog.delivery.details }}</div>

      </div>
    </DialogSheet>
  </section>
</template>
