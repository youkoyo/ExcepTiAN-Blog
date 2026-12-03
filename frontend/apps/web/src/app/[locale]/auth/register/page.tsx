// allauth 邮箱注册入口，提交后在同一页显示收件提示。
import { accountMetadata } from '~/features/account/metadata'

export { RegisterPage as default } from '~/features/account/AccountForms'
export const generateMetadata = accountMetadata('register.title')
