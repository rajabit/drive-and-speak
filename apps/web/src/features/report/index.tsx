import { line, vocabularyByPart } from '@ds/content'
import type { PartId, Report as ReportData } from '@ds/contracts'
import { buildReport, latestTest, PASS_MARK } from '@ds/scoring'
import { useEffect } from 'react'
import { Link, useSearchParams } from 'react-router'
import { playLine } from '../../audio/playLine'
import { useProgress } from '../../progress/store'
import { Button, buttonClass } from '../../ui/Button'
import { formatNumber, formatPercent } from '../../ui/format'
import { LPlate } from '../../ui/LPlate'
import { useLocale } from '../../ui/locale'
import { Page } from '../../ui/Page'
import { SignPlate } from '../../ui/SignPlate'
import { partWord } from '../../ui/words'
import { type Revision, revisions, SKILLS, strongestAndWeakest } from './model'
import { useStrings } from './strings'

/** One sentence that says what is going well and what to do next. */
function encouragement(report: ReportData, t: ReturnType<typeof useStrings>, fa: boolean) {
  if (report.overall === null) return null
  const { strong, weak } = strongestAndWeakest(report.skills)
  if (strong && weak && (report.skills[weak] as number) < PASS_MARK)
    return fa
      ? `${t(strong)} شما خوب پیش می‌رود؛ حالا کمی بیشتر روی ${t(weak)} کار کنید.`
      : `${t(strong)} is going well; now give ${t(weak).toLowerCase()} a bit more practice.`
  if (report.overall >= PASS_MARK)
    return fa
      ? 'آفرین! همین‌طور ادامه دهید تا انگلیسیِ پشت فرمان برایتان طبیعی شود.'
      : 'Well done! Carry on like this and English behind the wheel will feel natural.'
  return fa
    ? 'هر بار تمرین یک قدم جلوتر است؛ از کلمه‌های پایین شروع کنید.'
    : 'Every try moves you on; start with the words below.'
}

function Skill({ name, score }: { name: string; score: number | null }) {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  return (
    <li className="break-inside-avoid py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-lg font-semibold">{name}</span>
        {score === null ? (
          <span className="text-kerb">{t('noData')}</span>
        ) : (
          <span className="font-semibold">
            <span aria-hidden="true">{score >= PASS_MARK ? '✓ ' : '! '}</span>
            {t(score >= PASS_MARK ? 'good' : 'more')}
            <span className="ms-3 text-2xl font-bold">{formatPercent(score, locale)}</span>
          </span>
        )}
      </div>
      {score !== null && (
        <div aria-hidden="true" className="relative mt-1 h-3 rounded-full bg-paint">
          <div
            className={`h-full rounded-full ${score >= PASS_MARK ? 'bg-route' : 'bg-tarmac'}`}
            style={{ width: `${score}%` }}
          />
          {/* The line to cross. */}
          <div
            className="absolute -inset-y-1 w-0.5 bg-stop"
            style={{ insetInlineStart: `${PASS_MARK}%` }}
          />
        </div>
      )}
    </li>
  )
}

const linkClass =
  'no-print inline-flex min-h-11 items-center font-semibold text-motorway underline underline-offset-4'

function Entry({ entry, focused }: { entry: Revision; focused: boolean }) {
  const t = useStrings()
  const word = entry.kind === 'word' ? vocabularyByPart.get(entry.partId) : undefined
  const sentenceId = word?.sentenceLineIds[0]
  const sentence = entry.kind === 'sentence' ? entry : sentenceId ? line(sentenceId) : undefined
  const audio = entry.kind === 'sentence' ? entry.lineId : word?.wordLineId
  const partId: PartId | undefined = entry.kind === 'word' ? entry.partId : undefined

  return (
    <li
      id={partId && `word-${partId}`}
      className={`break-inside-avoid py-3 ${focused ? '-mx-3 rounded-plate bg-paint px-3' : ''}`}
    >
      {partId && (
        <p className="flex flex-wrap items-baseline gap-x-3">
          <bdi lang="en-GB" className="text-2xl font-bold wrap-anywhere">
            {partWord(partId)}
          </bdi>
          {word && (
            <>
              <bdi lang="en-GB" className="text-kerb">
                /{word.ipa}/
              </bdi>
              <span lang="fa">{word.meaningFa}</span>
            </>
          )}
        </p>
      )}
      {sentence && (
        <>
          <p dir="ltr" lang="en-GB" className="text-start text-lg rtl:text-right">
            {sentence.text}
          </p>
          <p lang="fa" dir="rtl" className="text-kerb ltr:text-left">
            {sentence.fa}
          </p>
        </>
      )}
      <div className="flex flex-wrap gap-x-5">
        {audio && (
          <button
            type="button"
            className={`${linkClass} cursor-pointer`}
            onClick={() => playLine(audio)}
          >
            {t('listen')}
          </button>
        )}
        {partId && (
          <Link to={`/explore?part=${partId}`} className={linkClass}>
            {t('onCar')}
          </Link>
        )}
      </div>
    </li>
  )
}

function Sheet() {
  const t = useStrings()
  const locale = useLocale((state) => state.locale)
  const events = useProgress((state) => state.events)
  const [params] = useSearchParams()
  const asked = params.get('word') as PartId | null
  // Only a whole driving test can be passed or failed, and practice does not change its result.
  const test = latestTest(events)
  const report = buildReport(test?.events ?? events)
  const passed = test !== null && report.passed
  const list = revisions(buildReport(events).revise)
  if (
    asked &&
    vocabularyByPart.has(asked) &&
    !list.some((e) => e.kind === 'word' && e.partId === asked)
  )
    list.unshift({ kind: 'word', partId: asked })

  useEffect(() => {
    if (asked) document.getElementById(`word-${asked}`)?.scrollIntoView({ block: 'center' })
  }, [asked])

  const verdict =
    report.overall === null ? 'nothing' : test ? (passed ? 'passed' : 'notPassed') : 'practice'

  return (
    <main className="mx-auto grid w-full max-w-5xl content-start gap-6 px-4 pt-3 pb-8 lg:grid-cols-2 lg:gap-10 print:block">
      <div className="grid content-start gap-4">
        <div className="flex items-center gap-4">
          <SignPlate kind={passed ? 'route' : 'local'} className="min-w-0 grow !px-6">
            <div lang={locale} dir={locale === 'fa' ? 'rtl' : 'ltr'}>
              <h2 className="text-2xl leading-snug font-bold sm:text-3xl">{t(verdict)}</h2>
              {report.overall !== null && (
                <p className="text-xl">
                  {t('overall')}: {formatPercent(report.overall, locale)}
                </p>
              )}
            </div>
          </SignPlate>
          <LPlate size="large" peeled={passed} />
        </div>
        <p className="text-lg">{encouragement(report, t, locale === 'fa') ?? t('nothingNote')}</p>
        {test && <p className="text-kerb">{t(test.mode)}</p>}
        {verdict === 'practice' && <p className="text-kerb">{t('practiceNote')}</p>}

        <ul className="divide-y-2 divide-paint">
          {SKILLS.map((id) => (
            <Skill key={id} name={t(id)} score={report.skills[id]} />
          ))}
        </ul>
        <p className="text-sm text-kerb">
          <span aria-hidden="true" className="me-2 inline-block h-4 w-0.5 bg-stop align-middle" />
          {t('passMark')}: {formatNumber(PASS_MARK, locale)}
          {locale === 'fa' ? '٪' : '%'}
        </p>

        <div className="no-print flex flex-wrap gap-2">
          <Link to="/quiz" className={`${buttonClass('main')} grow`}>
            {t('practise')}
          </Link>
          <Link to="/drive" className={`${buttonClass('plain')} grow`}>
            {t('drive')}
          </Link>
          {report.overall !== null && (
            <Button tone="plain" className="grow" onClick={() => window.print()}>
              {t('print')}
            </Button>
          )}
        </div>
      </div>

      {(report.overall !== null || list.length > 0) && (
        <section className="content-start">
          <h2 className="text-xl font-bold">{t('revise')}</h2>
          {list.length === 0 ? (
            <p className="py-3">{t('nothingToRevise')}</p>
          ) : (
            <ul className="divide-y-2 divide-paint">
              {list.map((entry) => (
                <Entry
                  key={entry.kind === 'word' ? entry.partId : entry.id}
                  entry={entry}
                  focused={entry.kind === 'word' && entry.partId === asked}
                />
              ))}
            </ul>
          )}
        </section>
      )}
    </main>
  )
}

export default function Report() {
  const t = useStrings()
  const loaded = useProgress((state) => state.loaded)
  return (
    <Page title={t('title')}>
      {loaded ? <Sheet /> : <p className="p-6 text-center">{t('loading')}</p>}
    </Page>
  )
}
