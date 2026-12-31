import { AppError } from '../common/app-error'
import { AddressNotAllowedError, type AddressPolicy } from './address-policy'

/** Recusa, no campo do formulário, a URL de um endereço interno não liberado (SEG-01). */
export async function assertAllowedUrl(
  policy: AddressPolicy,
  url: string,
  field: string,
): Promise<void> {
  try {
    await policy.assertUrl(url)
  } catch (error) {
    if (!(error instanceof AddressNotAllowedError)) throw error
    throw new AppError(400, 'VALIDATION_ERROR', error.message, {
      [field]: error.message,
    })
  }
}
