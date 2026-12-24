import type { Scene } from '@ds/contracts'
import { Button } from '../../ui/Button'
import { SignPlate } from '../../ui/SignPlate'
import { useStrings } from './strings'

type Props = {
  scene: Scene
  next: Scene | null
  onPractise(scene: Scene): void
  onAllScenes(): void
}

/** After one practised scene. */
export function SceneDone({ scene, next, onPractise, onAllScenes }: Props) {
  const t = useStrings()
  return (
    <div className="mx-auto grid min-h-dvh max-w-xl content-center gap-5 px-5 py-6">
      <SignPlate kind="route">
        <h1 className="text-2xl">{scene.title}</h1>
        <p dir="auto" className="mt-1 font-normal">
          {t('sceneDone')}
        </p>
      </SignPlate>
      <div className="grid gap-3">
        {next && <Button onClick={() => onPractise(next)}>{t('nextScene')}</Button>}
        <Button tone="plain" onClick={() => onPractise(scene)}>
          {t('again')}
        </Button>
        <Button tone="plain" onClick={onAllScenes}>
          {t('allScenes')}
        </Button>
      </div>
    </div>
  )
}
