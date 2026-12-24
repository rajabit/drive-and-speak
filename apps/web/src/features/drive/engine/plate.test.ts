import { AnswerFieldsSchema } from '@ds/contracts'
import { expect, it } from 'vitest'
import { isClean, randomPlate } from './plate'

it('makes plates the API accepts, without I or Q', () => {
  for (let i = 0; i < 5000; i++) {
    const plate = randomPlate(Math.random)
    expect(AnswerFieldsSchema.safeParse({ promptId: 'x', plate }).success).toBe(true)
    expect(plate).not.toMatch(/[IQ]/)
  }
})

it('uses only years that exist', () => {
  for (let i = 0; i < 5000; i++) {
    const age = Number(randomPlate(Math.random).slice(2, 4))
    expect((age >= 2 && age <= 26) || (age >= 51 && age <= 75)).toBe(true)
  }
})

it('rejects words, also across the gap and with digits read as letters', () => {
  expect(isClean('AB12 ASS')).toBe(false)
  expect(isClean('AS55 HOL')).toBe(false)
  expect(isClean('BO11 OCK')).toBe(false)
  expect(isClean('SH17 TER')).toBe(false)
  expect(isClean('KN08 END')).toBe(false)
  expect(isClean('LK24 XYZ')).toBe(true)
})
