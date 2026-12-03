// 申请重置邮件，未注册邮箱也使用统一提示。
import { accountMetadata } from '~/features/account/metadata'

export { ForgotPage as default } from '~/features/account/AccountForms'
export const generateMetadata = accountMetadata('forgot.title')
