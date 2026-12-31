import { expect, it } from 'vitest'
import { slugOf } from '../../src/organizations/slug'

it.each([
  ['Café & Cia.', 'cafe-cia'],
  ['  Ação   São João  ', 'acao-sao-joao'],
  ['株式会社', 'organizacao'],
  ['---', 'organizacao'],
  ['a'.repeat(80), 'a'.repeat(50)],
  [`${'a'.repeat(49)} bc`, 'a'.repeat(49)],
])('TROCA-05 o nome %s vira o endereço %s', (name, slug) => {
  expect(slugOf(name)).toBe(slug)
})
