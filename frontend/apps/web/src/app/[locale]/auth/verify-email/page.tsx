// 路径与 Django 发送的验证邮件链接一致。
import { accountMetadata } from '~/features/account/metadata'

export { default } from '~/features/account/VerifyEmailPage'
export const generateMetadata = accountMetadata('verify.title')
