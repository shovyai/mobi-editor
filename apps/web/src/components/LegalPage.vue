<script setup lang="ts">
import { computed, ref } from 'vue'
import { legal, legalReady } from '@/config/legal'
import { getTelemetryConsent, setTelemetryConsent } from '@/utils/telemetry'

const props = defineProps<{ kind: 'privacy' | 'terms' }>()
const title = computed(() => props.kind === `privacy` ? `隐私政策` : `用户协议`)
const telemetry = ref(getTelemetryConsent())
function toggleTelemetry() {
  setTelemetryConsent(telemetry.value)
}
</script>

<template>
  <main class="legal-page">
    <article>
      <a href="#" class="underline">返回编辑器</a>
      <h1>{{ title }}</h1>
      <p v-if="!legalReady" role="status">
        本文为待发布草稿，运营主体及备案信息正在补充。
      </p>
      <p>更新日期：{{ legal.updated }}。运营主体：{{ legal.operator || '待确认' }}。</p>
      <template v-if="kind === 'privacy'">
        <h2>一、编辑与本地存储</h2>
        <p>文章、主题偏好、公众号配置等编辑数据保存在当前浏览器。常规编辑不会将正文上传到墨笔服务器。清除浏览器数据可能导致本地草稿丢失，请定期导出备份。</p>
        <h2>二、图片空间</h2>
        <p>启用图片空间时，服务器保存图片、大小、宽高、文件摘要、上传和删除时间，以及用于防滥用的 IP 哈希和会话浏览器信息。图片地址为公开链接，持有完整地址的人可以访问。恢复码用于恢复空间，请妥善保管；服务器仅保存其摘要。</p>
        <p>你可以在「我的图片」删除单张或全部图片、更新恢复码及忘记当前设备。已删除图片的存储对象在 30 天内清理；已复制到公众号或其他第三方的副本需要在对应平台处理。</p>
        <h2>三、AI 主题推荐</h2>
        <p>推荐功能在你确认后，发送标题、最多前六段正文及文章结构至 Cloudflare 转发服务和 Typesafe（Jev）模型服务，用于给现有主题排序。墨笔的统计与额度存储不保存这些正文。请避免提交个人敏感信息、他人隐私及保密材料。</p>
        <p>服务端记录每日调用次数、成功和失败、输入/输出 token 数及耗时；使用每日变化的 IP HMAC 限制用量，网络标识次日清理，按日汇总的用量最多保留 90 天。上游失败的调用也可能计入额度。Cloudflare 与模型服务可能在境外处理请求，上游保留规则及接收方联系方式需要在发布前核实。</p>
        <h2>四、使用统计与反馈</h2>
        <p>配置统计服务时，默认采集随机设备标识、会话标识、时间、版本、视口信息及编辑、复制、换主题等功能事件，用于功能改进和留存分析。统计不会上传正文、标题、图片内容、密钥或恢复码。随机标识用于区分浏览器，清除本地数据会产生新标识，统计结果无法代表实名用户人数。</p>
        <label class="flex items-center gap-2"><input v-model="telemetry" type="checkbox" @change="toggleTelemetry">允许此浏览器参与使用统计</label>
        <p>关闭后停止发送统计事件，并清除尚未发送的队列。反馈由你主动提交，保存反馈文字和环境信息；请勿在反馈中填写密钥或敏感材料。反馈可能按运营配置转入内部 GitHub 或飞书处理。</p>
        <h2>五、公众号草稿与外部图床</h2>
        <p>使用公众号推送时，AppID 与 AppSecret 经服务器转给微信以获取接口凭证，服务器不持久保存 AppSecret。正文、封面及图片发送至你指定的公众号素材与草稿箱。外部图床按你选择的服务上传图片，适用该服务自身的隐私规则。</p>
        <h2>六、权利与联系</h2>
        <p>你可以关闭统计、删除本地编辑数据、删除图片空间中的图片，并申请查阅、更正或删除服务器保存的数据。请通过下方联系渠道说明请求，并提供能定位数据的空间信息或随机设备标识。身份核实仅用于处理请求。</p>
        <p>服务器日志、反馈和统计的具体保留周期，以及第三方服务的数据处理地区和规则，仍需运营主体在发布前核实。发生重大变更时，我们将更新日期并通过网页提示。</p>
      </template>
      <template v-else>
        <h2>一、服务范围</h2>
        <p>墨笔提供 Markdown 编辑、公众号排版、图片空间及可选的 AI 推荐与公众号草稿推送功能。使用上传、AI 或推送功能前，请阅读对应说明和隐私政策，并根据功能提示确认。</p>
        <h2>二、你的内容与责任</h2>
        <p>你的文章和图片权利归你或合法权利人所有。为提供你主动启用的功能，你授权我们在必要范围内处理、存储和传输相应内容。你应确保拥有使用内容的权利，遵守适用法律及公众号平台规则，避免上传侵权、违法或泄露隐私的内容。</p>
        <h2>三、额度与可用性</h2>
        <p>AI、图片空间及公众号推送受用量、安全和第三方服务限制。AI 按网络与全站设置每日额度，同一网络下的设备共享限额；额度于北京时间每日零时重置。额度可能调整，达到上限时界面会提示。编辑、普通换主题与复制功能仍可继续使用。</p>
        <p>AI 推荐仅供参考，请自行核对结果。请保留重要稿件的备份，并在公众号平台核对草稿和图片。第三方服务、网络和浏览器存储可能影响可用性。</p>
        <h2>四、软件与第三方权利</h2>
        <p>墨笔的软件、界面和标识受相应知识产权保护。项目源码按 GNU AGPL-3.0-or-later 发布，你可依据该许可证行使相应权利。第三方依赖按各自许可证处理。</p>
        <h2>五、服务变更与争议</h2>
        <p>我们可为维护、安全和成本控制调整功能和额度，并在影响较大时提供说明。限制或终止服务应遵守适用法律。依法享有的用户权利不受本文排除。遇到投诉、数据请求或服务问题，请通过下方渠道联系运营主体。</p>
      </template>
      <p v-if="legal.email">
        联系邮箱：<a :href="`mailto:${legal.email}`" class="underline">{{ legal.email }}</a>
      </p>
      <p v-else>
        公开联系邮箱待确认。
      </p>
      <LegalFooter />
    </article>
  </main>
</template>

<style scoped>
.legal-page { height: 100%; overflow-y: auto; background: hsl(var(--background)); color: hsl(var(--foreground)); }
article { max-width: 48rem; margin: 0 auto; padding: 2rem 1.25rem 4rem; line-height: 1.8; }
h1 { font-size: 1.75rem; font-weight: 600; margin: 1rem 0; }
h2 { font-size: 1.15rem; font-weight: 600; margin: 1.75rem 0 .5rem; }
p { margin: .75rem 0; }
</style>
