import { useEffect, useRef, useState } from 'react';
import { ChevronDown, MessageCircle, Phone, User, CheckCircle2 } from 'lucide-react';
import { company, initialConsultForm } from '../data/site';
import WechatQr from '../components/WechatQr';
import PageHeader from '../components/PageHeader';
import ScrollReveal from '../components/ScrollReveal';
import { useLanguage } from '../i18n/language';
import {
  CONSULT_LIMITS,
  consultErrorMessage,
  consultLengthError,
  getConsultContext,
  getConsultPrefill,
  isConsultAccepted,
} from '../data/consult';

// searchParams 由 App.jsx 的 ConsultRoute 传入：首屏 hydrate 那一轮要先用空参数，
// 与不带查询串的预渲染 HTML 保持一致。
export default function ConsultPage({ searchParams }) {
  const { language, copy } = useLanguage();
  const prefill = getConsultPrefill(searchParams, copy, language);
  const prefillContext = getConsultContext(searchParams, copy, language);
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [edits, setEdits] = useState({});
  const form = { ...initialConsultForm, ...prefill, ...edits };
  const nameLength = form.name.length;
  const nameOver = Math.max(0, nameLength - CONSULT_LIMITS.name);
  const contentLength = form.content.length;
  const contentRemaining = CONSULT_LIMITS.content - contentLength;
  const contentOver = Math.max(0, -contentRemaining);
  const edit = (field, value) => {
    setError(null);
    setEdits((draft) => ({ ...draft, [field]: value }));
  };
  // 蜜罐字段与表单打开时刻，用于识别自动化提交，对真人无感
  const [fax, setFax] = useState('');
  // 在 effect 里用本地单调时钟记录打开时刻，既不在 render 期间调用非纯函数，
  // 也不受客户端与服务器时钟偏差影响。初值 null 会让服务端放行，属于安全的失败方向。
  const openedAt = useRef(null);
  useEffect(() => {
    openedAt.current = performance.now();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const lengthError = consultLengthError(form, copy);
    if (lengthError) {
      setError(lengthError);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const fillMs = openedAt.current === null
        ? null
        : Math.max(0, Math.round(performance.now() - openedAt.current));
      const res = await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, language, fax, fillMs }),
      });

      // 返回的不是 JSON（例如网关的 HTML 错误页）时，别让解析异常冒到界面上
      const data = await res.json().catch(() => ({}));

      if (!isConsultAccepted(res.ok, data)) {
        setError(consultErrorMessage(res.status, data, copy.consultPage.submitError));
        return;
      }

      setSubmitted(true);
    } catch {
      // 断网、超时走这里，同样不把原始报错显示给客户
      setError(copy.consultPage.submitError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface pt-16 lg:pt-20 pb-16">
      <PageHeader title={copy.consultPage.title} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid lg:grid-cols-2 gap-8 lg:gap-12">
          <ScrollReveal>
            <div className="panel panel-raised rounded-2xl p-8 border border-line">
              {prefillContext && (
                <p className="text-xs font-medium text-brand-700 mb-4">{prefillContext}</p>
              )}
              <h2 className="text-lg font-bold text-ink mb-2">{copy.consultPage.formTitle}</h2>
              <p className="text-sm text-ink-3 mb-6">
                {copy.consultPage.formDesc}
              </p>

              {submitted ? (
                <div className="text-center py-12">
                  <div className="w-16 h-16 rounded-full bg-accent-100 flex items-center justify-center mx-auto mb-4">
                    <CheckCircle2 className="w-8 h-8 text-accent-600" />
                  </div>
                  <h3 className="text-lg font-bold text-ink mb-2">{copy.consultPage.successTitle}</h3>
                  <p className="text-sm text-ink-2">
                    {copy.consultPage.successDesc}
                  </p>
                  <button
                    onClick={() => { setSubmitted(false); setEdits({}); }}
                    className="mt-6 px-5 py-2 text-sm font-medium text-accent-700 bg-accent-50 rounded-lg hover:bg-accent-100 transition-colors"
                  >
                    {copy.consultPage.continue}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  {/* 蜜罐：视觉隐藏但不用 display:none，真人看不到也 Tab 不到。
                      autocomplete="off" 防止密码管理器误填。 */}
                  <input
                    type="text"
                    name="fax"
                    value={fax}
                    onChange={(e) => setFax(e.target.value)}
                    tabIndex={-1}
                    autoComplete="off"
                    aria-hidden="true"
                    className="absolute w-px h-px -m-px overflow-hidden opacity-0 pointer-events-none"
                  />
                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <label htmlFor="consult-name" className="block text-sm text-ink-2">{copy.consultPage.name}</label>
                      <span
                        id="consult-name-hint"
                        className={`text-xs tabular-nums ${nameOver > 0 ? 'text-red-700 font-medium' : 'text-ink-3'}`}
                      >
                        {nameLength}/{CONSULT_LIMITS.name}
                      </span>
                    </div>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
                      <input
                        id="consult-name"
                        type="text"
                        autoComplete="name"
                        required
                        aria-invalid={nameOver > 0 || undefined}
                        aria-describedby={nameOver > 0 ? 'consult-name-error' : 'consult-name-hint'}
                        value={form.name}
                        onChange={(e) => edit('name', e.target.value)}
                        placeholder={copy.consultPage.namePlaceholder}
                        className={`w-full min-h-11 pl-10 pr-4 py-2.5 bg-surface-2 border rounded-lg text-ink text-base sm:text-sm placeholder:text-ink-3 focus:outline-none focus:ring-1 transition-all ${
                          nameOver > 0
                            ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
                            : 'border-line focus:border-brand-600/50 focus:ring-brand-600/20'
                        }`}
                      />
                    </div>
                    {nameOver > 0 && (
                      <p id="consult-name-error" role="alert" className="mt-1.5 text-xs text-red-700 font-medium tabular-nums">
                        {copy.consultPage.charsOver
                          .replace('{count}', String(nameOver))
                          .replace('{max}', String(CONSULT_LIMITS.name))}
                      </p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="consult-phone" className="block text-sm text-ink-2 mb-1.5">{copy.consultPage.phone}</label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
                      <input
                        id="consult-phone"
                        type="tel"
                        autoComplete="tel"
                        required
                        value={form.phone}
                        onChange={(e) => edit('phone', e.target.value)}
                        placeholder={copy.consultPage.phonePlaceholder}
                        className="w-full min-h-11 pl-10 pr-4 py-2.5 bg-surface-2 border border-line rounded-lg text-ink text-base sm:text-sm placeholder:text-ink-3 focus:outline-none focus:border-brand-600/50 focus:ring-1 focus:ring-brand-600/20 transition-all"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="consult-type" className="block text-sm text-ink-2 mb-1.5">{copy.consultPage.type}</label>
                    {/* appearance-none 去掉了系统箭头，得自己补一个，否则看起来像只读文本框 */}
                    <div className="relative">
                      <select
                        id="consult-type"
                        value={form.type}
                        onChange={(e) => edit('type', e.target.value)}
                        className="w-full min-h-11 pl-4 pr-10 py-2.5 bg-surface-2 border border-line rounded-lg text-ink text-base sm:text-sm focus:outline-none focus:border-brand-600/50 focus:ring-1 focus:ring-brand-600/20 transition-all appearance-none"
                      >
                        {copy.data.consultationTypes.map((item) => (
                          <option key={item.value} value={item.value}>{item.label}</option>
                        ))}
                      </select>
                      <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-3" />
                    </div>
                  </div>

                  <div>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <label htmlFor="consult-content" className="block text-sm text-ink-2">{copy.consultPage.content}</label>
                      <span className={`text-xs tabular-nums ${contentOver > 0 ? 'text-red-700 font-medium' : 'text-ink-3'}`}>
                        {contentLength}/{CONSULT_LIMITS.content}
                      </span>
                    </div>
                    <textarea
                      id="consult-content"
                      required
                      rows={4}
                      aria-invalid={contentOver > 0 || undefined}
                      aria-describedby="consult-content-hint"
                      value={form.content}
                      onChange={(e) => edit('content', e.target.value)}
                      placeholder={copy.consultPage.contentPlaceholder}
                      className={`w-full px-4 py-2.5 bg-surface-2 border rounded-lg text-ink text-base sm:text-sm placeholder:text-ink-3 focus:outline-none focus:ring-1 transition-all resize-none ${
                        contentOver > 0
                          ? 'border-red-400 focus:border-red-500 focus:ring-red-500/20'
                          : 'border-line focus:border-brand-600/50 focus:ring-brand-600/20'
                      }`}
                    />
                    <p
                      id="consult-content-hint"
                      role={contentOver > 0 ? 'alert' : undefined}
                      className={`mt-1.5 text-xs tabular-nums ${contentOver > 0 ? 'text-red-700 font-medium' : 'text-ink-3'}`}
                    >
                      {contentOver > 0
                        ? copy.consultPage.charsOver
                          .replace('{count}', String(contentOver))
                          .replace('{max}', String(CONSULT_LIMITS.content))
                        : copy.consultPage.charsRemaining.replace('{count}', String(contentRemaining))}
                    </p>
                  </div>

                  {error && (
                    <div role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
                      {error}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 bg-brand-900 hover:bg-brand-800 disabled:bg-brand-800/50 disabled:cursor-not-allowed text-white font-semibold rounded-xl transition-all shadow-lg shadow-brand-900/30"
                  >
                    {submitting ? copy.consultPage.submitting : copy.consultPage.submit}
                  </button>
                </form>
              )}
            </div>
          </ScrollReveal>

          {/* 桌面端二维码在左、表单在右；DOM 里表单在前，手机上表单因此排在最前面 ——
              访客就在这台手机上，扫不了自己屏幕上的二维码，要翻两屏才看到表单等于没有表单。 */}
          <ScrollReveal className="lg:order-first">
            <div>
              <div className="panel panel-raised rounded-2xl p-8 border border-line mb-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-10 h-10 rounded-xl bg-brand-50 flex items-center justify-center">
                    <MessageCircle className="w-5 h-5 text-brand-600" />
                  </div>
                  <div>
                    <h2 className="text-lg font-bold text-ink">{copy.consultPage.wechatTitle}</h2>
                    <p className="text-xs text-ink-3">{copy.consultPage.wechatDesc}</p>
                  </div>
                </div>

                <div className="flex flex-col items-center py-4">
                  <WechatQr alt={copy.consultPage.wechatTitle} fallbackText={copy.consultPage.qr} />
                  <p className="text-sm text-ink-2 text-center">
                    {copy.consultPage.scanHint}
                  </p>
                  <p className="text-xs text-ink-3 text-center mt-1">
                    {copy.consultPage.hours}{copy.data.businessDays} {company.businessHours}
                  </p>
                </div>

                <div className="h-px bg-line my-6" />

                <div className="flex items-center gap-3">
                  <Phone className="w-5 h-5 text-brand-600" />
                  <div>
                    <div className="text-sm text-ink-2">{copy.consultPage.call}</div>
                    <a href={company.telHref} className="text-lg font-bold text-ink hover:text-brand-600 transition-colors">
                      {company.phone}
                    </a>
                  </div>
                </div>
              </div>

              <div className="panel panel-raised rounded-2xl p-6 border border-line">
                <h2 className="text-sm font-bold text-ink mb-3">{copy.consultPage.scope}</h2>
                <div className="grid grid-cols-2 gap-2">
                  {copy.data.consultationTopics.map((t) => (
                    <div key={t} className="flex items-center gap-2 text-sm text-ink-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-brand-400" />
                      {t}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </div>
    </div>
  );
}
