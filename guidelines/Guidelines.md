# BandWith Design & Architecture Guidelines

## The six rules of every screen
They hold for everything we build or change: app, site, Academy, every device. A screen that fails one goes back before anybody sees it.
1. **Hierarchy.** One thing is first, one is second, the rest is quiet. Two large things never compete.
2. **Next step.** In three seconds a person who has never seen the page knows what to do. One main action, in lime.
3. **What can be touched.** A button does something, an arrow opens a page, a pencil changes that thing. Everything else is only to read and doesn't look like a button. At least 44 px.
4. **Bold, not busy.** Size and black carry the strength, not more elements. Lime is for the action and for what is live now.
5. **True.** It works with little data, long names, every language and no signal, and everything written is true now.
6. **One experience.** The same thing looks, is called and behaves the same everywhere.

## 90% Viewport Rule & Peeking Elements Standard
To eliminate "false bottoms" (the illusion of completeness where users assume there is no more content and fail to scroll):
1. **Peeking Affordance**:
   - In creation wizards, modals, sheets, and scrollable application views, never let the visible content align flush with the bottom boundary or fixed bottom action bar when more content exists below the fold.
   - The subsequent section, form field, or card must visually "peek" (~10% visible cut-off) into the viewport.
2. **PeekingScrollContainer Component**:
   - Use `<PeekingScrollContainer>` (located at `@/app/components/ui/PeekingScrollContainer`) or the `usePeekingScroll()` hook for scrollable bodies.
   - It dynamically applies a bottom alpha gradient mask (`mask-image: linear-gradient(...)`) whenever scrollable content remains below the fold, smoothly clearing once the user reaches the bottom.
3. **Modal & Sheet Height**:
   - Bottom sheets and floating modals should cap height at `max-h-[90vh]` or `max-h-[92vh]` (or bottom sheet equivalent) so background context remains visible and the modal itself feels responsive and non-trapping.

<!--
System Guidelines


Use this file to provide the AI with rules and guidelines you want it to follow.
This template outlines a few examples of things you can add. You can add your own sections and format it to suit your needs

TIP: More context isn't always better. It can confuse the LLM. Try and add the most important rules you need

# General guidelines

Any general rules you want the AI to follow.
For example:

* Only use absolute positioning when necessary. Opt for responsive and well structured layouts that use flexbox and grid by default
* Refactor code as you go to keep code clean
* Keep file sizes small and put helper functions and components in their own files.

--------------

# Design system guidelines
Rules for how the AI should make generations look like your company's design system

Additionally, if you select a design system to use in the prompt box, you can reference
your design system's components, tokens, variables and components.
For example:

* Use a base font-size of 14px
* Date formats should always be in the format “Jun 10”
* The bottom toolbar should only ever have a maximum of 4 items
* Never use the floating action button with the bottom toolbar
* Chips should always come in sets of 3 or more
* Don't use a dropdown if there are 2 or fewer options

You can also create sub sections and add more specific details
For example:


## Button
The Button component is a fundamental interactive element in our design system, designed to trigger actions or navigate
users through the application. It provides visual feedback and clear affordances to enhance user experience.

### Usage
Buttons should be used for important actions that users need to take, such as form submissions, confirming choices,
or initiating processes. They communicate interactivity and should have clear, action-oriented labels.

### Variants
* Primary Button
  * Purpose : Used for the main action in a section or page
  * Visual Style : Bold, filled with the primary brand color
  * Usage : One primary button per section to guide users toward the most important action
* Secondary Button
  * Purpose : Used for alternative or supporting actions
  * Visual Style : Outlined with the primary color, transparent background
  * Usage : Can appear alongside a primary button for less important actions
* Tertiary Button
  * Purpose : Used for the least important actions
  * Visual Style : Text-only with no border, using primary color
  * Usage : For actions that should be available but not emphasized
-->
