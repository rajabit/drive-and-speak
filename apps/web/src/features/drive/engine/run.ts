import type {
  LearningEvent,
  ModeRules,
  NewLearningEvent,
  PartId,
  SafetyQuestion,
  Scene,
  SceneNode,
} from '@ds/contracts'

/** Where the learner is in a test. Plain data, so it can be saved and carried on later. */
export type Run = {
  /**
   * Marks what the learner does as part of one whole test. Null when practising one scene, and
   * once the examiner has given the result, so that nothing said afterwards can change it.
   */
  test: LearningEvent['test'] | null
  sceneIds: string[]
  sceneIndex: number
  nodeId: string
  /** Safety question picked for the current node. */
  questionId: string | null
  /** Safety questions that must not come up again, including ones from earlier runs. */
  askedIds: string[]
  /** What surrounds the learner. A new object each time a clip starts, even for the same clip. */
  clip: { id: string; waitForEnd: boolean } | null
  /** The last thing the learner was told. */
  lineId: string | null
  /** Options or parts wrongly picked for the current question. */
  mistakes: string[]
  answerShown: boolean
  /** The spoken question has a score, so the learner may move on. */
  answered: boolean
  events: LearningEvent[]
}

export type DriveContent = {
  scenes: readonly Scene[]
  questions: readonly SafetyQuestion[]
}

/** The outside world, passed in so the engine can be tested without a browser. */
export type DriveDeps = DriveContent & {
  rules: ModeRules
  random(): number
  now(): number
  record(event: NewLearningEvent): void
}

export const freshQuestion = {
  questionId: null,
  mistakes: [],
  answerShown: false,
  answered: false,
} satisfies Partial<Run>

export function startRun(
  scenes: readonly Scene[],
  askedIds: string[] = [],
  test: Run['test'] = null,
): Run {
  const [first] = scenes
  if (!first) throw new Error('A run needs at least one scene')
  return {
    ...freshQuestion,
    test,
    sceneIds: scenes.map((scene) => scene.id),
    sceneIndex: 0,
    nodeId: first.start,
    askedIds,
    clip: null,
    lineId: null,
    events: [],
  }
}

export function sceneOf(run: Run, { scenes }: DriveContent): Scene {
  const scene = scenes.find(({ id }) => id === run.sceneIds[run.sceneIndex])
  if (!scene) throw new Error(`Unknown scene "${run.sceneIds[run.sceneIndex]}"`)
  return scene
}

export function nodeOf(run: Run, content: DriveContent): SceneNode {
  const scene = sceneOf(run, content)
  const node = scene.nodes[run.nodeId]
  if (!node) throw new Error(`Scene "${scene.id}" has no node "${run.nodeId}"`)
  return node
}

export function questionOf(run: Run, { questions }: DriveContent): SafetyQuestion | null {
  return questions.find(({ id }) => id === run.questionId) ?? null
}

/** The question to answer aloud, if the current node asks for one. */
export function promptOf(run: Run, content: DriveContent): string | null {
  const node = nodeOf(run, content)
  if (node.type === 'speak') return node.promptId
  if (node.type !== 'safety-question' || node.kind !== 'tell-me') return null
  return questionOf(run, content)?.promptId ?? null
}

/** The controls that count as right, if the current node asks the learner to use one. */
export function partsOf(run: Run, content: DriveContent): readonly PartId[] {
  const node = nodeOf(run, content)
  if (node.type === 'tap-part') return node.partIds
  if (node.type !== 'safety-question' || node.kind !== 'show-me') return []
  return questionOf(run, content)?.partIds ?? []
}

/** False when lessons changed since the run was saved and it can no longer be continued. */
export function canResume(run: Run, content: DriveContent): boolean {
  const known = run.sceneIds.every((id) => content.scenes.some((scene) => scene.id === id))
  if (!known) return false
  const scene = sceneOf(run, content)
  const questionKnown = run.questionId === null || questionOf(run, content) !== null
  return run.nodeId in scene.nodes && questionKnown
}

export function pickWeighted<T extends { weight: number }>(
  branches: readonly T[],
  random: () => number,
): T {
  const total = branches.reduce((sum, { weight }) => sum + weight, 0)
  let left = random() * total
  for (const branch of branches) {
    left -= branch.weight
    if (left < 0) return branch
  }
  return branches[branches.length - 1] as T
}

/** A question of this kind that has not been asked; once all have been, any of them again. */
export function pickQuestion(
  kind: SafetyQuestion['kind'],
  run: Run,
  { questions, random }: Pick<DriveDeps, 'questions' | 'random'>,
): SafetyQuestion {
  const pool = questions.filter((question) => question.kind === kind)
  const unasked = pool.filter(({ id }) => !run.askedIds.includes(id))
  const choices = unasked.length > 0 ? unasked : pool
  const picked = choices[Math.floor(random() * choices.length)]
  if (!picked) throw new Error(`There are no ${kind} questions`)
  return picked
}

/**
 * The clip most likely to come next, so it can load while the learner is busy.
 * `entered` is false while the current node still has to start.
 */
export function upcomingClip(run: Run, content: DriveContent, entered: boolean): string | null {
  const scene = sceneOf(run, content)
  const upcoming = content.scenes.find(({ id }) => id === run.sceneIds[run.sceneIndex + 1])
  const following = entered ? nextNode(nodeOf(run, content)) : run.nodeId
  return (
    (following && firstClip(scene, following)) ??
    (upcoming && firstClip(upcoming, upcoming.start)) ??
    null
  )
}

function firstClip(scene: Scene, from: string): string | null {
  const seen = new Set<string>()
  for (let id: string | null = from; id && !seen.has(id); ) {
    seen.add(id)
    const node: SceneNode | undefined = scene.nodes[id]
    if (!node) return null
    if (node.type === 'clip') return node.clipId
    id = nextNode(node)
  }
  return null
}

/** Where the scene goes if the learner gets it right. */
function nextNode(node: SceneNode): string | null {
  switch (node.type) {
    case 'end':
      return null
    case 'result':
      return node.passed
    case 'random':
      return node.branches.reduce((a, b) => (b.weight > a.weight ? b : a)).next
    case 'choose':
      return node.options.find((option) => option.correct)?.next ?? node.next
    default:
      return node.next
  }
}

/** Things the learner does once that last until they are undone: the belt stays on, the engine running. */
export const LASTING_PARTS: readonly PartId[] = ['seat-belt', 'ignition']

/** Which of them are already done when the current scene starts, going by the scenes before it. */
export function partsInUse(run: Run, content: DriveContent): PartId[] {
  const { number } = sceneOf(run, content)
  const inUse = new Set<PartId>()
  for (const scene of content.scenes.filter((earlier) => earlier.number < number))
    for (const node of Object.values(scene.nodes)) {
      const part = node.type === 'tap-part' && LASTING_PARTS.find((id) => node.partIds.includes(id))
      if (part && !inUse.delete(part)) inUse.add(part)
    }
  return [...inUse]
}
