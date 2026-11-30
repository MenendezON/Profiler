/** Rendu PNG d'un élément (satori → SVG → resvg → PNG), police Inter embarquée. */
import { readFileSync } from 'node:fs'
import type { ReactElement } from 'react'
import satori from 'satori'
import { Resvg } from '@resvg/resvg-js'

const font = (file: string) => readFileSync(new URL(`./fonts/${file}`, import.meta.url))
let fonts: Array<{ name: string; data: Buffer; weight: 400 | 700; style: 'normal' }> | null = null

export async function renderPng(element: ReactElement, width: number, height: number) {
  fonts ??= [
    { name: 'Inter', data: font('inter-latin-400-normal.woff'), weight: 400, style: 'normal' },
    { name: 'Inter', data: font('inter-latin-700-normal.woff'), weight: 700, style: 'normal' },
  ]
  const svg = await satori(element, { width, height, fonts })
  return new Resvg(svg, { fitTo: { mode: 'width', value: width } }).render().asPng()
}

export function pngResponse(png: Uint8Array, cache: string) {
  return new Response(png as unknown as BodyInit, { headers: { 'Content-Type': 'image/png', 'Cache-Control': cache } })
}
