<!-- A chat message as stored (cleaned HTML), shown safely. The browser's parser
     reads it (DOMParser never runs scripts or loads images), and only these are
     rebuilt: bold, italics, underline, strike, line breaks, http/https links and
     @mentions (<span class="mention">, which only the server can add). Every other
     tag is dropped but its text is kept; attributes other than a link's address
     are never copied. Nothing is inserted as raw HTML. -->
<script setup lang="ts">
import { computed, h, type VNode } from 'vue'

const props = defineProps<{ html: string }>()

const TAGS: Record<string, string> = {
  b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', strike: 's', s: 's', del: 's',
}

function build(node: Node): (VNode | string)[] {
  const out: (VNode | string)[] = []
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      out.push(child.textContent ?? '')
      return
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return
    const el = child as Element
    const name = el.localName
    if (name === 'script' || name === 'style' || name === 'template') return
    if (name === 'br') {
      out.push(h('br'))
      return
    }
    if (name === 'a') {
      const href = (el.getAttribute('href') ?? '').trim()
      if (/^https?:\/\//i.test(href)) {
        out.push(h('a', { href, target: '_blank', rel: 'noopener noreferrer nofollow' }, build(el)))
        return
      }
    }
    if (name === 'span' && el.classList.contains('mention')) {
      out.push(h('span', { class: 'mention' }, build(el)))
      return
    }
    const tag = TAGS[name]
    if (tag) out.push(h(tag, build(el)))
    else out.push(...build(el)) // keep the text, drop the tag
  })
  return out
}

const nodes = computed(() => {
  if (!props.html.includes('<') && !props.html.includes('&')) return [props.html]
  return build(new DOMParser().parseFromString(props.html, 'text/html').body)
})

const Render = () => nodes.value
</script>

<template><Render /></template>
