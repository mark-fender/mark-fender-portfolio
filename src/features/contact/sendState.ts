export type SendStatus = 'idle' | 'sending' | 'sent';
export type SendEvent =
  { type: 'submit' } | { type: 'success' } | { type: 'failure' } | { type: 'edit' };

// The button ignores presses while a message is on its way or has just gone out.
export const isBusy = (status: SendStatus) => status === 'sending' || status === 'sent';

export const sendReducer = (status: SendStatus, event: SendEvent): SendStatus => {
  switch (event.type) {
    case 'submit':
      return isBusy(status) ? status : 'sending';
    case 'success':
      return status === 'sending' ? 'sent' : status;
    case 'failure':
      // The error text lives in the form; the button is simply ready again.
      return status === 'sending' ? 'idle' : status;
    case 'edit':
      // Typing after a send readies the button for the next message.
      return status === 'sent' ? 'idle' : status;
  }
};

// Settles no sooner than `ms`, so a fast reply doesn't flash the spinner. Rejections wait too.
export const atLeast = async <T>(work: Promise<T>, ms: number): Promise<T> => {
  const [result] = await Promise.allSettled([
    work,
    new Promise((resolve) => setTimeout(resolve, ms)),
  ]);
  if (result.status === 'rejected') throw result.reason;
  return result.value;
};
