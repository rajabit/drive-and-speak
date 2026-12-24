// @vitest-environment happy-dom
import type { AnswerResult, PronunciationResult } from '@ds/contracts'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLocale } from '../ui/locale'
import { SpeechError, scoreAnswer, scorePronunciation } from './api'
import { useConsent } from './consent'
import { recordMicrophone } from './microphone'
import { SpeakAnswer } from './SpeakAnswer'
import { SpeakLine, weakestSound } from './SpeakLine'

vi.mock('./microphone', () => ({ recordMicrophone: vi.fn() }))
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  scorePronunciation: vi.fn(),
  scoreAnswer: vi.fn(),
}))

const line: PronunciationResult = {
  overall: 70,
  words: [
    { text: 'Use', score: 90, phonemes: [{ ipa: 's', score: 40 }] },
    {
      text: 'the',
      score: 55,
      phonemes: [
        { ipa: 'ð', score: 20 },
        { ipa: 'ə', score: 60 },
      ],
    },
  ],
  remaining: 5,
}
const answer: AnswerResult = {
  transcript: 'pedal must be hard',
  verdict: 'partly',
  meaning: 40,
  clarity: 90,
  metKeyPointIds: ['pedal-feel'],
  missedKeyPointIds: ['test-moving-off', 'no-pulling'],
  feedback: 'Good start.',
  feedbackFa: 'شروع خوبی بود.',
  remaining: 5,
}

/** Stands in for the microphone: hands over a recording, or null, when told to stop. */
function microphone(audio: Blob | null = new Blob(['x'])) {
  const cancel = vi.fn()
  vi.mocked(recordMicrophone).mockImplementation(async ({ onEnd }) => ({
    stop: () => onEnd(audio),
    cancel,
  }))
  return cancel
}
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole('button', { name }))
  })

beforeEach(() => {
  useLocale.setState({ locale: 'en' })
  useConsent.setState({ given: true })
  microphone()
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('SpeakLine', () => {
  it('asks for consent before it opens the microphone', async () => {
    useConsent.getState().setGiven(false)
    render(<SpeakLine lineId="horn-warn" />)
    await press('Speak')
    await press('Not now')
    expect(recordMicrophone).not.toHaveBeenCalled()
    await press('Speak')
    await press('Agree and start recording')
    expect(recordMicrophone).toHaveBeenCalledOnce()
    expect(localStorage.getItem('ds-speech-consent')).toBe('yes')
  })
  it('says which words need work and which sound to practise', async () => {
    vi.mocked(scorePronunciation).mockResolvedValue(line)
    const onScored = vi.fn()
    render(<SpeakLine lineId="horn-warn" onScored={onScored} />)
    await press('Speak')
    await press('Done')
    expect(onScored).toHaveBeenCalledWith(line)
    const words = screen.getAllByRole('listitem').map((item) => item.textContent)
    expect(words.slice(0, 2)).toEqual(['Usegood', 'theneeds work'])
    expect(screen.getByText('/ð/')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Say it again' })).toBeTruthy()
  })
  it('picks the weakest sound from the words that need work', () => {
    expect(weakestSound(line)).toMatchObject({ ipa: 'ð', word: 'the' })
    expect(weakestSound({ ...line, words: line.words.slice(0, 1) })).toBeNull()
  })
  it('explains problems and scores nothing', async () => {
    const onScored = vi.fn()
    render(<SpeakLine lineId="horn-warn" onScored={onScored} />)
    vi.mocked(scorePronunciation).mockRejectedValue(new SpeechError('visitor-limit'))
    await press('Speak')
    await press('Done')
    expect(screen.getByRole('status').textContent).toContain('again tomorrow')

    microphone(null)
    await press('Speak')
    await press('Done')
    expect(screen.getByRole('status').textContent).toContain('closer to the microphone')

    vi.mocked(recordMicrophone).mockRejectedValue(new DOMException('', 'NotAllowedError'))
    await press('Speak')
    expect(screen.getByRole('status').textContent).toContain('site settings')
    expect(onScored).not.toHaveBeenCalled()
  })
  it('lets go of the microphone when cancelled or closed', async () => {
    const cancel = microphone()
    const { unmount } = render(<SpeakLine lineId="horn-warn" />)
    await press('Speak')
    await press('Cancel')
    expect(cancel).toHaveBeenCalledTimes(1)
    await press('Speak')
    unmount()
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(scorePronunciation).not.toHaveBeenCalled()
  })
})

describe('SpeakAnswer', () => {
  it('shows what was heard, what was missing and the model answer', async () => {
    vi.mocked(scoreAnswer).mockResolvedValue(answer)
    render(<SpeakAnswer promptId="tell-me-1-a" showFeedback onScored={() => {}} />)
    await press('Answer')
    await press('Done')
    const text = screen.getByRole('status').textContent
    expect(text).toContain('Partly correct')
    expect(text).toContain('pedal must be hard')
    expect(text).toContain("I'd test the brakes as I set off.")
    expect(text).toContain('Brakes should not feel spongy or slack.')
  })
  it('only confirms the answer in Test mode, and takes just one', async () => {
    vi.mocked(scoreAnswer).mockResolvedValue(answer)
    const onScored = vi.fn()
    render(<SpeakAnswer promptId="tell-me-1-a" showFeedback={false} onScored={onScored} />)
    await press('Answer')
    await press('Done')
    expect(onScored).toHaveBeenCalledWith(answer)
    expect(screen.getByRole('status').textContent).toBe('Your answer was received.')
    expect(screen.queryByRole('button', { name: /answer/i })).toBeNull()
  })
  it('starts afresh for the next question and drops a late score', async () => {
    let finish = (_: AnswerResult) => {}
    vi.mocked(scoreAnswer).mockReturnValue(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const onScored = vi.fn()
    const { rerender } = render(
      <SpeakAnswer promptId="tell-me-1-a" showFeedback onScored={onScored} />,
    )
    await press('Answer')
    await press('Done')
    rerender(<SpeakAnswer promptId="tell-me-2-a" showFeedback onScored={onScored} />)
    await act(async () => finish(answer))
    expect(onScored).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Answer' })).toBeTruthy()
  })
})
