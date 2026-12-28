import { useEffect, useRef } from 'react'
import type { PricingContent } from './plans'
import { money, thbRateText } from './quote'

export type PayNote = { text: string; error?: boolean }

/** The last look before Payni: what is bought, what it costs, and one button. */
export function ReviewDialog({
  credit,
  amount,
  currency,
  thbRate,
  paying,
  note,
  onPay,
  onClose,
}: {
  credit: PricingContent['credit']
  amount: number
  currency: string
  /** THB for 1 unit of `currency`; null when Payni charges the page currency or has no rate. */
  thbRate: number | null
  paying: boolean
  note: PayNote | null
  onPay: () => void
  onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const payButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const element = dialog.current
    // The browser keeps the keyboard inside, closes on Escape and gives the focus back.
    if (element && !element.open) element.showModal()
    payButton.current?.focus()
    return () => element?.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="review"
      aria-labelledby="review-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      <div className="review-body">
        <header className="review-head">
          <div>
            <p className="review-kicker">{credit.summary_label}</p>
            <h2 id="review-title">{credit.card_title}</h2>
          </div>
          <button type="button" className="review-close" aria-label="Close" onClick={onClose}>
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m4 4 8 8m0-8-8 8" />
            </svg>
          </button>
        </header>

        <dl className="review-lines">
          <div>
            <dt>Credit</dt>
            <dd>{money(amount, currency)}</dd>
          </div>
          {thbRate && (
            <div>
              <dt>Exchange rate</dt>
              <dd>{thbRateText(thbRate, currency)}</dd>
            </div>
          )}
          <div className="review-total">
            <dt>{thbRate ? 'You pay about' : 'You pay'}</dt>
            <dd>{thbRate ? money(amount * thbRate, 'THB') : money(amount, currency)}</dd>
          </div>
        </dl>

        {note && (
          <p className={note.error ? 'review-note error' : 'review-note'} role={note.error ? 'alert' : 'status'}>
            {note.text}
          </p>
        )}

        <button ref={payButton} type="button" className="review-pay" onClick={onPay} disabled={paying}>
          {paying ? 'Opening Payni…' : credit.pay_label}
        </button>
        <p className="review-disclaimer">{credit.disclaimer}</p>
      </div>
    </dialog>
  )
}
