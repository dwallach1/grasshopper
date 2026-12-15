'use client';

/**
 * Rolling digits for a stored value. The text is the stored value the instant it
 * changes; the roll is only the reveal (bible §12.6). Non-digits sit still.
 */

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

export function Odometer({ text, className, still = false }: { readonly text: string; readonly className?: string; readonly still?: boolean }) {
  const chars = [...text];
  // key digits from the right so the cents column stays the same element as the value grows
  return (
    <span className={className} data-still={still ? 'true' : undefined}>
      <span className="tide-sr">{text}</span>
      {chars.map((char, index) => {
        const fromRight = chars.length - index;
        if (!DIGITS.includes(char)) {
          return (
            <span key={'s' + fromRight + char} className="tide-odo-sym" aria-hidden="true">
              {char}
            </span>
          );
        }
        return (
          <span key={'d' + fromRight} className="tide-odo-col" aria-hidden="true">
            <span className="tide-odo-reel" style={{ transform: 'translateY(' + -Number(char) * 10 + '%)' }}>
              {DIGITS.map((digit) => (
                <span key={digit}>{digit}</span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
