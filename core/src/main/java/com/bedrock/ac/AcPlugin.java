package com.bedrock.ac;

/**
 * 双端插件 SPI：服务端插件、客户端插件都实现这一层，核心规则一行不改。
 * 服务端实现见 com.bedrock.ac.server.BedrockAcPlugin，
 * 客户端实现见 com.bedrock.ac.client.BedrockAcClient / DesktopClientPlugin。
 */
public interface AcPlugin {

    String name();

    void onEnable();

    void onDisable();

    /** 每次检出报告时回调（clean 也会回调，便于记日志）。 */
    void onReport(Report report);
}
