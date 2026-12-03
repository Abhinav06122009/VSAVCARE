package com.vsavcare.kids.vpn

import android.content.Intent
import android.net.VpnService
import android.os.ParcelFileDescriptor
import com.vsavcare.kids.network.ControlPlaneClient
import com.vsavcare.kids.policy.PolicyRepository
import java.io.FileInputStream
import java.io.FileOutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.nio.ByteBuffer
import java.util.concurrent.Executors

/**
 * Local TUN VpnService implementing a real UDP DNS proxy for system-wide web filtering without root.
 * - Evaluates queried hostnames locally against PolicyRepository (Whitelist / Blacklist / 30+ categories).
 * - Returns NXDOMAIN for blocked domains.
 * - Forwards allowed DNS queries to 1.1.1.3 via protect() socket so normal internet browsing works cleanly.
 */
class ParentalVpnService : VpnService() {
    companion object {
        @Volatile
        var isRunning: Boolean = false
            private set
    }

    private var vpnInterface: ParcelFileDescriptor? = null
    private val dnsExecutor = Executors.newFixedThreadPool(4)

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startTunnel()
        return START_STICKY
    }

    private fun startTunnel() {
        if (isRunning) return
        val builder = Builder()
            .setSession("VSAVCARE Safe Web Filter")
            .addAddress("10.8.0.2", 32)
            .addDnsServer("1.1.1.3")
            .addRoute("1.1.1.3", 32)
        vpnInterface = builder.establish() ?: return
        isRunning = true

        Thread {
            val fd = vpnInterface?.fileDescriptor ?: return@Thread
            val input = FileInputStream(fd)
            val output = FileOutputStream(fd)
            val buffer = ByteArray(4096)

            while (isRunning) {
                val len = try {
                    input.read(buffer)
                } catch (_: Exception) {
                    break
                }
                if (len <= 0) continue
                val packetCopy = buffer.copyOf(len)
                dnsExecutor.execute {
                    handleDnsPacket(packetCopy, output)
                }
            }
        }.start()
    }

    private fun handleDnsPacket(packet: ByteArray, output: FileOutputStream) {
        if (packet.size < 28) return
        val version = (packet[0].toInt() ushr 4) and 0x0F
        if (version != 4) return
        val ipHeaderLen = (packet[0].toInt() and 0x0F) * 4
        val protocol = packet[9].toInt() and 0xFF
        if (protocol != 17 || packet.size < ipHeaderLen + 8 + 12) return

        val srcPort = ((packet[ipHeaderLen].toInt() and 0xFF) shl 8) or (packet[ipHeaderLen + 1].toInt() and 0xFF)
        val dstPort = ((packet[ipHeaderLen + 2].toInt() and 0xFF) shl 8) or (packet[ipHeaderLen + 3].toInt() and 0xFF)
        if (dstPort != 53) return

        val dnsOffset = ipHeaderLen + 8
        val dnsPayload = packet.copyOfRange(dnsOffset, packet.size)
        val domain = extractDnsQueryDomain(dnsPayload)

        val allowed = if (domain != null) {
            val ok = PolicyRepository.evaluateDomain(this, domain)
            Thread { ControlPlaneClient.evaluateWebUrlSync(this, "https://$domain") }.start()
            ok
        } else {
            true
        }

        val dnsReply = if (allowed) {
            forwardDnsToUpstream(dnsPayload) ?: return
        } else {
            buildNxDomainReply(dnsPayload)
        }

        val ipReply = wrapInIpv4UdpResponse(
            srcIp = packet.copyOfRange(16, 20), // swap dst -> src
            dstIp = packet.copyOfRange(12, 16), // swap src -> dst
            srcPort = dstPort,
            dstPort = srcPort,
            payload = dnsReply
        )
        synchronized(output) {
            try {
                output.write(ipReply)
            } catch (_: Exception) {
            }
        }
    }

    private fun forwardDnsToUpstream(dnsQuery: ByteArray): ByteArray? {
        return try {
            DatagramSocket().use { sock ->
                protect(sock)
                sock.soTimeout = 3000
                val upstream = InetAddress.getByName("1.1.1.3")
                sock.send(DatagramPacket(dnsQuery, dnsQuery.size, upstream, 53))
                val respBuf = ByteArray(2048)
                val respPacket = DatagramPacket(respBuf, respBuf.size)
                sock.receive(respPacket)
                respBuf.copyOf(respPacket.length)
            }
        } catch (_: Exception) {
            null
        }
    }

    private fun buildNxDomainReply(query: ByteArray): ByteArray {
        val reply = query.copyOf()
        if (reply.size >= 4) {
            reply[2] = (reply[2].toInt() or 0x81).toByte() // QR=1, RD=1
            reply[3] = 0x83.toByte() // RA=1, RCODE=3 (NXDOMAIN)
        }
        return reply
    }

    private fun wrapInIpv4UdpResponse(srcIp: ByteArray, dstIp: ByteArray, srcPort: Int, dstPort: Int, payload: ByteArray): ByteArray {
        val totalLen = 20 + 8 + payload.size
        val pkt = ByteBuffer.allocate(totalLen)
        pkt.put(0x45.toByte()) // Version 4, IHL 5
        pkt.put(0x00.toByte())
        pkt.putShort(totalLen.toShort())
        pkt.putShort(0) // ID
        pkt.putShort(0x4000.toShort()) // DF
        pkt.put(64.toByte()) // TTL
        pkt.put(17.toByte()) // UDP
        pkt.putShort(0) // IP checksum placeholder
        pkt.put(srcIp)
        pkt.put(dstIp)

        // Compute IPv4 header checksum
        val arr = pkt.array()
        var sum = 0
        for (i in 0 until 20 step 2) {
            sum += ((arr[i].toInt() and 0xFF) shl 8) or (arr[i + 1].toInt() and 0xFF)
        }
        while ((sum ushr 16) != 0) sum = (sum and 0xFFFF) + (sum ushr 16)
        val cksum = sum.inv() and 0xFFFF
        arr[10] = (cksum ushr 8).toByte()
        arr[11] = (cksum and 0xFF).toByte()

        pkt.position(20)
        pkt.putShort(srcPort.toShort())
        pkt.putShort(dstPort.toShort())
        pkt.putShort((8 + payload.size).toShort())
        pkt.putShort(0) // UDP checksum optional in IPv4
        pkt.put(payload)
        return arr
    }

    private fun extractDnsQueryDomain(dnsPayload: ByteArray): String? {
        if (dnsPayload.size < 13) return null
        var idx = 12
        val labels = mutableListOf<String>()
        while (idx < dnsPayload.size) {
            val labelLen = dnsPayload[idx].toInt() and 0xFF
            if (labelLen == 0) break
            idx++
            if (idx + labelLen > dnsPayload.size) return null
            labels.add(String(dnsPayload, idx, labelLen))
            idx += labelLen
        }
        return if (labels.isNotEmpty()) labels.joinToString(".") else null
    }

    override fun onDestroy() {
        isRunning = false
        dnsExecutor.shutdownNow()
        try {
            vpnInterface?.close()
        } catch (_: Exception) {
        }
        super.onDestroy()
    }
}
