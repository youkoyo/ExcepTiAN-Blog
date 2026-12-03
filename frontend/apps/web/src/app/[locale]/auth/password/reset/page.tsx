// 从邮件链接读取一次性凭据，用户确认后更新密码。
import { accountMetadata } from '~/features/account/metadata'

export { ResetPage as default } from '~/features/account/AccountForms'
export const generateMetadata = accountMetadata('reset.title')
