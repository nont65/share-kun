export default defineAppConfig({
  ui: {
    colors: { primary: 'blue', success: 'blue', neutral: 'slate' },
    card: { slots: { root: 'rounded-2xl' } },
    button: { slots: { base: 'rounded-xl' } },
    input: {
      slots: { root: 'w-full min-w-0', base: 'h-11 rounded-xl text-base' },
      variants: { variant: { outline: 'ring-slate-500 dark:ring-slate-400' } },
      defaultVariants: { size: 'xl' }
    },
    select: {
      slots: {
        base: 'h-11 w-full min-w-0 rounded-xl text-base',
        item: 'min-h-11',
        itemLabel: 'whitespace-normal wrap-anywhere'
      },
      variants: { variant: { outline: 'ring-slate-500 dark:ring-slate-400' } },
      defaultVariants: { size: 'xl' }
    },
    textarea: {
      slots: { root: 'w-full min-w-0', base: 'rounded-xl text-base' },
      variants: { variant: { outline: 'ring-slate-500 dark:ring-slate-400' } },
      defaultVariants: { size: 'xl' }
    }
  }
})
