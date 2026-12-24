// Four made-up configs with made-up secrets, and one file that is no config: what batfish-answer.json was asked about.
export const core1 = `Building configuration...

Current configuration : 4242 bytes
!
version 17.9
service password-encryption
hostname Core-SW-01
enable secret 9 s3cr3t
username admin privilege 15 secret 9 s3cr3t
aaa new-model
crypto isakmp key s3cr3t address 1.2.3.4
snmp-server community s3cr3t RO
tacacs-server key 7 s3cr3t
!
interface Vlan10
 ip address 10.10.0.1 255.255.255.0
 ip access-group USERS in
!
interface GigabitEthernet1/0/1
 no switchport
 ip address 10.0.0.1 255.255.255.0
 ip ospf message-digest-key 1 md5 7 s3cr3t
!
interface GigabitEthernet1/0/2
 switchport access vlan 10
 switchport mode access
!
router ospf 1
 network 10.0.0.0 0.255.255.255 area 0
!
router bgp 65001
 neighbor 10.0.0.2 remote-as 65009
 neighbor 10.0.0.2 password 7 s3cr3t
 neighbor 203.0.113.9 remote-as 65100
!
ip access-list extended USERS
 permit ip 10.10.0.0 0.0.0.255 any
!
line vty 0 4
 password 7 s3cr3t
 transport input ssh
!
end
`;
export const core2 = `version 17.9
hostname Core-SW-02
enable secret 9 s3cr3t
interface GigabitEthernet1/0/1
 no switchport
 ip address 10.0.0.2 255.255.255.0
!
interface GigabitEthernet1/0/3
 no switchport
 ip address 10.10.0.1 255.255.255.0
!
interface Loopback0
 ip address 2.2.2.2 255.255.255.255
!
router ospf 1
 network 0.0.0.0 255.255.255.255 area 1
!
router bgp 65002
 neighbor 10.0.0.1 remote-as 65001
!
ip route 172.16.0.0 255.255.0.0 10.0.0.1
!
end
`;
export const junos = `set version 21.4R3
set system host-name FW-J
set system root-authentication encrypted-password "s3cr3t"
set snmp community s3cr3t authorization read-only
set interfaces ge-0/0/0 unit 0 family inet address 10.0.0.3/24
set routing-options static route 0.0.0.0/0 next-hop 10.0.0.1
set routing-options static route 10.77.0.0/16 next-hop 10.0.0.9
`;
export const forti = `config system global
    set hostname "FG-1"
end
config system interface
    edit "port1"
        set vdom "root"
        set ip 10.0.0.4 255.255.255.0
        set type physical
    next
end
config system admin
    edit "admin"
        set password s3cr3t
    next
end
`;
